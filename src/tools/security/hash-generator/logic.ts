import { md5, sha1 } from '@noble/hashes/legacy.js';
import { sha256, sha384, sha512 } from '@noble/hashes/sha2.js';
import { sha3_256 } from '@noble/hashes/sha3.js';
import { bytesToBase64 } from '@/engines/base64';
import { abortError } from '@/lib/errors';
import { formatBytes } from '@/lib/format';
import type { Readout } from '@/lib/readout';
import { s } from './strings';

type Hasher = { update(data: Uint8Array): unknown; digest(): Uint8Array };

export const ALGORITHMS = [
  { id: 'md5', name: 'MD5', create: (): Hasher => md5.create(), note: s.notCollisionResistant },
  {
    id: 'sha1',
    name: 'SHA-1',
    create: (): Hasher => sha1.create(),
    note: s.notCollisionResistant,
  },
  { id: 'sha256', name: 'SHA-256', create: (): Hasher => sha256.create(), note: undefined },
  { id: 'sha384', name: 'SHA-384', create: (): Hasher => sha384.create(), note: undefined },
  { id: 'sha512', name: 'SHA-512', create: (): Hasher => sha512.create(), note: undefined },
  { id: 'sha3-256', name: 'SHA3-256', create: (): Hasher => sha3_256.create(), note: undefined },
] as const;

export type AlgorithmId = (typeof ALGORITHMS)[number]['id'];
export type Digests = Record<AlgorithmId, Uint8Array>;

export type HashOptions = { format: 'hex' | 'base64'; uppercase: boolean; expected: string };

/** Feeds chunks through every algorithm in one pass. Call `add`, then `finish`. */
export function createMultiHasher() {
  const hashers = ALGORITHMS.map((algorithm) => ({ id: algorithm.id, hasher: algorithm.create() }));
  return {
    add(chunk: Uint8Array) {
      for (const { hasher } of hashers) hasher.update(chunk);
    },
    finish(): Digests {
      const digests = {} as Digests;
      for (const { id, hasher } of hashers) digests[id] = hasher.digest();
      return digests;
    },
  };
}

export function hashBytes(bytes: Uint8Array): Digests {
  const hasher = createMultiHasher();
  hasher.add(bytes);
  return hasher.finish();
}

export function hashText(text: string): Digests {
  return hashBytes(new TextEncoder().encode(text));
}

export function toHex(bytes: Uint8Array, uppercase = false): string {
  let out = '';
  for (const byte of bytes) out += byte.toString(16).padStart(2, '0');
  return uppercase ? out.toUpperCase() : out;
}

export function toBase64(bytes: Uint8Array): string {
  return bytesToBase64(bytes);
}

export function encodeDigest(
  bytes: Uint8Array,
  options: Pick<HashOptions, 'format' | 'uppercase'>,
): string {
  return options.format === 'base64' ? toBase64(bytes) : toHex(bytes, options.uppercase);
}

const HEX_WORD = /^[0-9a-f]+$/;
/** What may separate the groups of one hash: "ba 78 16", "ba:78:16", "BA-78-16". */
const GROUP_GAP = /^[\s:-]+$/;

/**
 * Every hex string in a pasted checksum that could be the hash, in lower case.
 *
 * Checksum commands wrap the hash differently: `<hash>  file` (GNU),
 * `SHA256 (file) = <hash>` (BSD), `SHA2-256(file)= <hash>` (OpenSSL), bytes
 * apart as `ba 78 16 …` (certutil) or `ba:78:16:…`. Rather than guess which
 * part of the line is the hash, this lists each unbroken hex word, plus each
 * run of evenly sized hex groups joined into one. A file name such as
 * `64-bit.iso` after a hash is uneven, so it is never glued onto it.
 *
 * Words and runs are only ever taken whole. A slice of one (the first 32
 * digits of an unbroken SHA-256, or 16 of its 32 spaced bytes) is not a
 * candidate, so it cannot pass for an MD5.
 */
export function pastedHashes(pasted: string): string[] {
  const text = pasted.toLowerCase();
  const found: string[] = [];
  let groups: string[] = [];
  let wordEnd = 0;
  const closeRun = () => {
    if (groups.length > 1) found.push(groups.join(''));
    groups = [];
  };
  for (const match of text.matchAll(/[0-9a-z]+/g)) {
    const word = match[0];
    const gap = text.slice(wordEnd, match.index);
    wordEnd = match.index + word.length;
    const isHex = HEX_WORD.test(word);
    if (!(isHex && groups[0]?.length === word.length && GROUP_GAP.test(gap))) closeRun();
    if (isHex) {
      found.push(word);
      groups.push(word);
    }
  }
  closeRun();
  return found;
}

/** The algorithm whose digest is the pasted hash, if any. */
export function findMatch(digests: Digests, expected: string): AlgorithmId | null {
  const pasted = pastedHashes(expected);
  const rawBase64 = expected.trim();
  for (const algorithm of ALGORITHMS) {
    const digest = digests[algorithm.id];
    if (pasted.includes(toHex(digest)) || toBase64(digest) === rawBase64) return algorithm.id;
  }
  return null;
}

export function hashReadout(digests: Digests, size: number, options: HashOptions): Readout {
  const hasExpected = options.expected.trim() !== '';
  const match = hasExpected ? findMatch(digests, options.expected) : null;
  const matchName = ALGORITHMS.find((algorithm) => algorithm.id === match)?.name;
  return {
    summary: hasExpected
      ? match
        ? { tone: 'ok', text: s.matchTheHashYou(matchName) }
        : { tone: 'danger', text: s.noMatchTheHash }
      : undefined,
    sections: [
      {
        kind: 'rows',
        title: s.hashesOf(formatBytes(size)),
        rows: ALGORITHMS.map((algorithm) => ({
          label: algorithm.name,
          value: encodeDigest(digests[algorithm.id], options),
          hint: algorithm.note,
          mono: true,
          copy: true,
          tone: algorithm.id === match ? ('ok' as const) : ('neutral' as const),
        })),
      },
    ],
  };
}

export type RunContext = {
  /** Fires when a different input takes over or the cache is cleared. */
  signal: AbortSignal;
  /**
   * Reports the fraction done so far. The promise it returns settles once
   * somebody is waiting for the result, so a run that awaits it between
   * chunks stands still while nobody is.
   */
  progress: (fraction: number) => Promise<void>;
};

type Run<K, V> = {
  input: K;
  stop: () => void;
  join: (signal: AbortSignal, onProgress?: (fraction: number) => void) => Promise<V>;
};

/**
 * Keeps the latest run and its result, so that asking again for the same
 * input joins the run where it is, or reuses what it produced, instead of
 * starting over. Whoever asked can stop waiting (their signal aborts) without
 * stopping the run: an output option changing part of the way through a large
 * file must not throw the progress away. Only a different input, `clear` or a
 * failure ends a run.
 *
 * A request being abandoned is also all this cache hears when the input is
 * taken away for good, and it cannot tell the two apart. So a run that nobody
 * is waiting for is neither stopped on a guess nor left to finish: it is held
 * at its next `progress` call until somebody asks again.
 */
export function createRunCache<K, V>(start: (input: K, context: RunContext) => Promise<V>) {
  let latest: Run<K, V> | null = null;

  function begin(input: K): Run<K, V> {
    const controller = new AbortController();
    const waiting = new Set<(fraction: number) => void>();
    const held: (() => void)[] = [];
    let fraction = 0;
    let settled = false;

    // Wrapped so that a `start` that throws is a failed run like any other.
    const result = new Promise<V>((resolve) => {
      resolve(
        start(input, {
          signal: controller.signal,
          progress(done) {
            fraction = done;
            for (const report of waiting) report(done);
            return new Promise((release) => {
              if (waiting.size > 0) release();
              else held.push(release);
            });
          },
        }),
      );
    });

    const run: Run<K, V> = {
      input,
      stop: () => controller.abort(),
      join(signal, onProgress) {
        return new Promise<V>((resolve, reject) => {
          const report = (done: number) => onProgress?.(done);
          const leave = () => {
            waiting.delete(report);
            signal.removeEventListener('abort', abandon);
          };
          const abandon = () => {
            leave();
            reject(abortError());
          };
          signal.addEventListener('abort', abandon, { once: true });
          waiting.add(report);
          // Whoever joins part of the way through sees where the run has got to.
          if (!settled) report(fraction);
          if (waiting.size > 0) for (const release of held.splice(0)) release();
          result.then(resolve, reject).finally(leave);
        });
      },
    };

    result.then(
      () => {
        settled = true;
      },
      () => {
        settled = true;
        // Forgotten, so that asking again retries instead of repeating the failure.
        if (latest === run) latest = null;
      },
    );
    return run;
  }

  return {
    /**
     * The result for `input`. Starts a run only if the latest one, in progress
     * or finished, was for a different input.
     */
    get(input: K, signal: AbortSignal, onProgress?: (fraction: number) => void): Promise<V> {
      if (signal.aborted) return Promise.reject(abortError());
      if (!latest || latest.input !== input) {
        latest?.stop();
        latest = begin(input);
      }
      return latest.join(signal, onProgress);
    },
    /** Stops the run in progress, if any, and forgets the result. */
    clear(): void {
      latest?.stop();
      latest = null;
    },
  };
}
