/*
 * Everything about Argon2 hashes except computing one: checking parameters,
 * choosing the salt, writing and reading the encoded form, and the readouts.
 * The computation itself is in compute.ts, which only the worker loads, so the
 * WebAssembly never lands on the page's main thread.
 */
import { base64ToBytes, bytesToBase64 } from '@/engines/base64';
import { bytesToHex, hexToBytes, randomBytes } from '@/engines/secure-random';
import { ToolError } from '@/lib/errors';
import { formatNumber } from '@/lib/format';
import type { Readout, ReadoutSection } from '@/lib/readout';
import {
  MAX_HASH_LENGTH,
  MAX_ITERATIONS,
  MAX_MEMORY_KIB,
  MAX_PARALLELISM,
  MAX_SALT_BYTES,
  MIN_HASH_LENGTH,
  MIN_SALT_BYTES,
  RANDOM_SALT_BYTES,
} from './limits';
import type { Options } from './options';
import { s } from './strings';

export type Variant = 'argon2id' | 'argon2i' | 'argon2d';

export const VARIANT_NAMES: Record<Variant, string> = {
  argon2id: s.argon2id,
  argon2i: s.argon2i,
  argon2d: s.argon2d,
};

/** The one version current libraries write and this tool computes: 1.3. */
export const ARGON2_VERSION = 19;

export type Argon2Params = {
  variant: Variant;
  /** KiB. */
  memory: number;
  iterations: number;
  parallelism: number;
  salt: Uint8Array;
  /** Bytes. */
  hashLength: number;
};

export type Argon2Result = Argon2Params & { hash: Uint8Array; encoded: string };

export type ParsedEncoded = Argon2Params & { hash: Uint8Array };

const isWhole = (value: number, min: number, max: number) =>
  Number.isInteger(value) && value >= min && value <= max;

/** "64 MiB", or KiB below one MiB. */
export function memorySize(kib: number): string {
  return kib >= 1024 ? s.mib(formatNumber(kib / 1024, 2)) : s.kib(formatNumber(kib, 0));
}

const memoryText = (kib: number) => s.memoryValue(formatNumber(kib, 0), memorySize(kib));

/**
 * Refuses parameters Argon2 does not allow, and those beyond what this page
 * will compute. Run before any work starts, on the page and in the worker.
 */
export function checkParams(params: Argon2Params): void {
  if (!isWhole(params.parallelism, 1, MAX_PARALLELISM)) {
    throw new ToolError(s.parallelismOutOfRange(MAX_PARALLELISM));
  }
  if (!isWhole(params.iterations, 1, MAX_ITERATIONS)) {
    throw new ToolError(s.iterationsOutOfRange(MAX_ITERATIONS));
  }
  if (!Number.isInteger(params.memory) || params.memory < 8 * params.parallelism) {
    throw new ToolError(s.memoryTooLow(8 * params.parallelism));
  }
  if (params.memory > MAX_MEMORY_KIB) {
    throw new ToolError(
      s.memoryTooHigh(formatNumber(params.memory, 0), memoryText(MAX_MEMORY_KIB)),
    );
  }
  if (!isWhole(params.hashLength, MIN_HASH_LENGTH, MAX_HASH_LENGTH)) {
    throw new ToolError(s.hashLengthOutOfRange(MIN_HASH_LENGTH, MAX_HASH_LENGTH));
  }
  checkSalt(params.salt);
}

function checkSalt(salt: Uint8Array): void {
  if (salt.length < MIN_SALT_BYTES) throw new ToolError(s.saltTooShort(salt.length));
  if (salt.length > MAX_SALT_BYTES) throw new ToolError(s.saltTooLong(MAX_SALT_BYTES));
}

/** The salt the options ask for: fresh random bytes, or the person's own, as UTF-8 text or hex. */
export function saltFromOptions(
  options: Pick<Options, 'salt' | 'saltValue'>,
  random: (count: number) => Uint8Array = randomBytes,
): Uint8Array {
  if (options.salt === 'random') return random(RANDOM_SALT_BYTES);
  const value = options.salt === 'hex' ? options.saltValue.trim() : options.saltValue;
  if (!value) throw new ToolError(s.enterASalt);
  let salt: Uint8Array;
  if (options.salt === 'hex') {
    try {
      salt = hexToBytes(value);
    } catch {
      throw new ToolError(s.saltNotHex);
    }
  } else {
    salt = new TextEncoder().encode(value);
  }
  checkSalt(salt);
  return salt;
}

/** The parameters for a new hash, checked. */
export function paramsFromOptions(
  options: Options,
  random: (count: number) => Uint8Array = randomBytes,
): Argon2Params {
  const params: Argon2Params = {
    variant: options.variant,
    memory: options.memory,
    iterations: options.iterations,
    parallelism: options.parallelism,
    hashLength: options.hashLength,
    salt: saltFromOptions(options, random),
  };
  checkParams(params);
  return params;
}

/** Base64 as the reference implementation writes it: standard alphabet, no padding. */
function b64(bytes: Uint8Array): string {
  return bytesToBase64(bytes).replace(/=+$/, '');
}

/** The encoded string: `$argon2id$v=19$m=65536,t=3,p=4$<salt>$<hash>`. */
export function encodeHash(params: Argon2Params, hash: Uint8Array): string {
  const { variant, memory, iterations, parallelism, salt } = params;
  return `$${variant}$v=${ARGON2_VERSION}$m=${memory},t=${iterations},p=${parallelism}$${b64(salt)}$${b64(hash)}`;
}

/** Strict Base64: the alphabet, no padding, a possible length, and the one canonical spelling. */
function strictBase64(text: string, message: string): Uint8Array {
  if (!/^[A-Za-z0-9+/]+$/.test(text) || text.length % 4 === 1) throw new ToolError(message);
  const bytes = base64ToBytes(text);
  // Unused low bits must be zero, so one hash has exactly one spelling.
  if (b64(bytes) !== text) throw new ToolError(message);
  return bytes;
}

function parseNumber(text: string, name: string): number {
  // Decimal without leading zeros, as the reference implementation writes it.
  if (!/^(0|[1-9]\d{0,9})$/.test(text)) throw new ToolError(s.badNumber(name));
  return Number(text);
}

const ENCODED_PATTERN =
  /^\$(argon2id|argon2i|argon2d)\$(?:v=([^$]*)\$)?m=([^,$]*),t=([^,$]*),p=([^,$]*)\$([^$]*)\$([^$]*)$/;

/**
 * Reads an encoded Argon2 hash, refusing anything malformed, truncated or
 * beyond what this page computes, before any work is done.
 */
export function parseEncoded(text: string): ParsedEncoded {
  const encoded = text.trim();
  if (!encoded) throw new ToolError(s.enterAnEncodedHash);
  const match = ENCODED_PATTERN.exec(encoded);
  if (!match) throw new ToolError(s.notAnArgon2Hash);
  const [, variant = '', version, m = '', t = '', p = '', saltText = '', hashText = ''] = match;
  if (version === undefined) throw new ToolError(s.noVersion);
  if (version !== String(ARGON2_VERSION)) throw new ToolError(s.unsupportedVersion(version));
  const salt = strictBase64(saltText, s.badSaltBase64);
  const hash = strictBase64(hashText, s.badHashBase64);
  if (hash.length < MIN_HASH_LENGTH) throw new ToolError(s.hashTooShort);
  if (hash.length > MAX_HASH_LENGTH) throw new ToolError(s.hashTooLong(MAX_HASH_LENGTH));
  const parsed: ParsedEncoded = {
    variant: variant as Variant,
    memory: parseNumber(m, 'm'),
    iterations: parseNumber(t, 't'),
    parallelism: parseNumber(p, 'p'),
    salt,
    hash,
    hashLength: hash.length,
  };
  checkParams(parsed);
  return parsed;
}

/** Compares in time that depends only on the lengths, never on where they differ. */
export function constantTimeEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let difference = 0;
  for (let index = 0; index < a.length; index += 1) {
    difference |= (a[index] ?? 0) ^ (b[index] ?? 0);
  }
  return difference === 0;
}

function paramRows(params: Argon2Params): ReadoutSection {
  return {
    kind: 'rows',
    rows: [
      { label: s.variant, value: VARIANT_NAMES[params.variant] },
      { label: s.version, value: s.versionValue },
      { label: s.memory, value: memoryText(params.memory) },
      { label: s.iterations, value: String(params.iterations) },
      { label: s.parallelism, value: s.lanes(params.parallelism) },
      { label: s.hashLength, value: s.bytes(params.hashLength) },
      { label: s.saltBase64, value: b64(params.salt), mono: true, copy: true },
      { label: s.saltHexLabel, value: bytesToHex(params.salt), mono: true, copy: true },
    ],
  };
}

export function hashReadout(result: Argon2Result, randomSalt: boolean): Readout {
  const sections: ReadoutSection[] = [
    {
      kind: 'rows',
      rows: [
        { label: s.encoded, value: result.encoded, mono: true, copy: true },
        { label: s.rawHex, value: bytesToHex(result.hash), mono: true, copy: true },
      ],
    },
    paramRows(result),
    randomSalt
      ? { kind: 'note', tone: 'info', text: s.freshSalt }
      : { kind: 'note', tone: 'warn', text: s.ownSalt },
  ];
  if (result.parallelism > 1) sections.push({ kind: 'note', tone: 'neutral', text: s.lanesNote });
  return {
    summary: {
      tone: 'ok',
      text: s.hashedWith(
        VARIANT_NAMES[result.variant],
        memorySize(result.memory),
        s.passes(result.iterations),
        s.lanes(result.parallelism),
      ),
    },
    sections,
  };
}

export function verifyReadout(parsed: ParsedEncoded, matches: boolean): Readout {
  return {
    summary: matches ? { tone: 'ok', text: s.matches } : { tone: 'danger', text: s.doesNotMatch },
    sections: [paramRows(parsed)],
  };
}
