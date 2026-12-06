import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
  ALGORITHMS,
  createMultiHasher,
  createRunCache,
  encodeDigest,
  findMatch,
  hashBytes,
  hashReadout,
  hashText,
  pastedHashes,
  toBase64,
  toHex,
  type Digests,
  type RunContext,
} from './logic';

const NODE_NAMES = {
  md5: 'md5',
  sha1: 'sha1',
  sha256: 'sha256',
  sha384: 'sha384',
  sha512: 'sha512',
  'sha3-256': 'sha3-256',
};

describe('known answers', () => {
  it('hashes the empty string', () => {
    const digests = hashText('');
    expect(toHex(digests.md5)).toBe('d41d8cd98f00b204e9800998ecf8427e');
    expect(toHex(digests.sha1)).toBe('da39a3ee5e6b4b0d3255bfef95601890afd80709');
    expect(toHex(digests.sha256)).toBe(
      'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
    );
    expect(toHex(digests['sha3-256'])).toBe(
      'a7ffc6f8bf1ed76651c14756a061d662f580ff4de43b49fa82d80a4b80f8434a',
    );
  });

  it('hashes "abc"', () => {
    const digests = hashText('abc');
    expect(toHex(digests.md5)).toBe('900150983cd24fb0d6963f7d28e17f72');
    expect(toHex(digests.sha1)).toBe('a9993e364706816aba3e25717850c26c9cd0d89d');
    expect(toHex(digests.sha256)).toBe(
      'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
    );
    expect(toHex(digests.sha512)).toBe(
      'ddaf35a193617abacc417349ae20413112e6fa4e89a97ea20a9eeee64b55d39a2192992a274fc1a836ba3c23a3feebbd454d4423643ce80e2a9ac94fa54ca49f',
    );
  });

  it('agrees with the platform implementation on arbitrary data, including Unicode', () => {
    const inputs = [
      Buffer.from('The quick brown fox jumps over the lazy dog'),
      Buffer.from('héllo wörld 👋 日本語'),
      Buffer.from(Uint8Array.from({ length: 100_000 }, (_, index) => (index * 31) % 256)),
    ];
    for (const input of inputs) {
      const digests = hashBytes(input);
      for (const algorithm of ALGORITHMS) {
        expect(toHex(digests[algorithm.id]), algorithm.name).toBe(
          createHash(NODE_NAMES[algorithm.id]).update(input).digest('hex'),
        );
      }
    }
  });
});

describe('streaming', () => {
  it('gives the same result however the input is chunked', () => {
    const data = Uint8Array.from({ length: 10_000 }, (_, index) => index % 251);
    const whole = hashBytes(data);
    for (const size of [1, 7, 64, 4096, 9999]) {
      const hasher = createMultiHasher();
      for (let offset = 0; offset < data.length; offset += size)
        hasher.add(data.subarray(offset, offset + size));
      const chunked = hasher.finish();
      for (const algorithm of ALGORITHMS) {
        expect(toHex(chunked[algorithm.id]), `${algorithm.name} in chunks of ${size}`).toBe(
          toHex(whole[algorithm.id]),
        );
      }
    }
  });
});

describe('encoding', () => {
  const bytes = new Uint8Array([0x00, 0x0f, 0xab, 0xff]);

  it('encodes hex in either case and base64', () => {
    expect(toHex(bytes)).toBe('000fabff');
    expect(toHex(bytes, true)).toBe('000FABFF');
    expect(toBase64(bytes)).toBe('AA+r/w==');
    expect(encodeDigest(bytes, { format: 'base64', uppercase: true })).toBe('AA+r/w==');
    expect(encodeDigest(bytes, { format: 'hex', uppercase: true })).toBe('000FABFF');
  });
});

describe('comparison', () => {
  const digests = hashText('abc');
  const md5 = '900150983cd24fb0d6963f7d28e17f72';
  const sha256 = 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad';
  const sha512 =
    'ddaf35a193617abacc417349ae20413112e6fa4e89a97ea20a9eeee64b55d39a2192992a274fc1a836ba3c23a3feebbd454d4423643ce80e2a9ac94fa54ca49f';
  /** The hash as groups of `size` digits with `gap` between them. */
  const grouped = (hash: string, size: number, gap: string) =>
    (hash.match(new RegExp(`.{${size}}`, 'g')) ?? []).join(gap);

  it('normalises pasted hashes', () => {
    expect(pastedHashes(`  ${sha256.toUpperCase()}  `)).toEqual([sha256]);
    expect(pastedHashes(`${sha256}  download.iso`)).toEqual([sha256]);
    expect(pastedHashes('90:01:50:98')).toEqual(['90', '01', '50', '98', '90015098']);
    expect(pastedHashes('')).toEqual([]);
    expect(pastedHashes('no checksum in this')).toEqual([]);
  });

  it('finds which algorithm a pasted hash belongs to', () => {
    expect(findMatch(digests, sha256)).toBe('sha256');
    expect(findMatch(digests, `${sha256.toUpperCase()} *file.bin`)).toBe('sha256');
    expect(findMatch(digests, md5)).toBe('md5');
    expect(findMatch(digests, toBase64(digests.sha1))).toBe('sha1');
    expect(findMatch(digests, 'deadbeef')).toBeNull();
    expect(findMatch(digests, '   ')).toBeNull();
  });

  it('reads the hash out of the line each checksum command prints', () => {
    const lines = {
      'GNU sha256sum': `${sha256}  file.iso`,
      'GNU, binary mode': `${sha256} *file.iso`,
      'BSD sha256 and shasum --tag': `SHA256 (file.iso) = ${sha256}`,
      'openssl dgst': `SHA2-256(file.iso)= ${sha256}`,
      'openssl dgst -c': `SHA2-256(file.iso)= ${grouped(sha256, 2, ':')}`,
      'certutil, hash line': grouped(sha256, 2, ' '),
      'certutil, whole output on one line': `SHA256 hash of file.iso: ${grouped(sha256, 2, ' ')} CertUtil: -hashfile command completed successfully.`,
      'PowerShell Get-FileHash': `SHA256          ${sha256.toUpperCase()}       C:\\Users\\me\\file.iso`,
      'a labelled hash': `SHA-256: ${sha256}`,
      'an image digest': `sha256:${sha256}`,
    };
    for (const [command, line] of Object.entries(lines)) {
      expect(findMatch(digests, line), command).toBe('sha256');
    }
    expect(findMatch(digests, `MD5 (file.iso) = ${md5}`)).toBe('md5');
    expect(findMatch(digests, `SHA512 (file.iso) = ${sha512}`)).toBe('sha512');
  });

  it('ignores how a hash is split into groups', () => {
    for (const size of [2, 4, 8, 16, 32]) {
      for (const gap of [' ', ':', '-', '  ', '\t', '\n', ' : ']) {
        const pasted = grouped(sha256, size, gap);
        expect(findMatch(digests, pasted), JSON.stringify(pasted)).toBe('sha256');
        expect(findMatch(digests, pasted.toUpperCase()), JSON.stringify(pasted)).toBe('sha256');
      }
    }
    expect(findMatch(digests, grouped(md5, 2, ':'))).toBe('md5');
    // A long hash wrapped over two lines of a page.
    expect(findMatch(digests, grouped(sha512, 64, '\n'))).toBe('sha512');
  });

  it('does not glue a file name that looks like hex onto the hash', () => {
    for (const name of ['64-bit-installer.exe', 'cafe', 'deadbeef.iso', '2024-01-15-backup.zip']) {
      expect(findMatch(digests, `${sha256}  ${name}`), name).toBe('sha256');
      expect(findMatch(digests, `SHA256 (${name}) = ${sha256}`), name).toBe('sha256');
    }
    // A file stored under its own hash, as content-addressed stores do.
    expect(findMatch(digests, `${sha256}  ${sha256}`)).toBe('sha256');
    expect(findMatch(digests, `${sha256}  blobs/sha256/${sha256}`)).toBe('sha256');
  });

  it('never takes part of a longer hash for a shorter one', () => {
    // The MD5 of the input, followed by more digits or bytes of something else.
    expect(findMatch(digests, `${md5}00000000`)).toBeNull();
    expect(findMatch(digests, `0000${md5}`)).toBeNull();
    expect(findMatch(digests, `${grouped(md5, 2, ' ')} 00 00 00 00`)).toBeNull();
    expect(findMatch(digests, `00:00:${grouped(md5, 2, ':')}`)).toBeNull();
    expect(findMatch(digests, sha256.slice(0, 32))).toBeNull();
    expect(findMatch(digests, `x${sha256}`)).toBeNull();
    expect(findMatch(digests, `${sha256}x`)).toBeNull();
  });

  it('reports no match when a single digit differs, in any layout', () => {
    const wrong = sha256.replace(/d$/, 'e');
    expect(wrong).not.toBe(sha256);
    expect(findMatch(digests, wrong)).toBeNull();
    expect(findMatch(digests, `SHA256 (file.iso) = ${wrong}`)).toBeNull();
    expect(findMatch(digests, grouped(wrong, 2, ' '))).toBeNull();
    expect(findMatch(digests, grouped(sha256, 2, ' ').replace(/ ad$/, ''))).toBeNull();
  });

  it('matches a Base64 hash only when it is pasted on its own, exactly', () => {
    const base64 = toBase64(digests.sha256);
    expect(findMatch(digests, `  ${base64}\n`)).toBe('sha256');
    expect(findMatch(digests, `sha256-${base64}`)).toBeNull();
    expect(findMatch(digests, base64.toLowerCase())).toBeNull();
  });

  it('reports a match, a mismatch, or nothing in the readout', () => {
    const options = { format: 'hex', uppercase: false } as const;
    expect(hashReadout(digests, 3, { ...options, expected: '' }).summary).toBeUndefined();
    expect(hashReadout(digests, 3, { ...options, expected: sha256 }).summary).toEqual({
      tone: 'ok',
      text: 'Match: the hash you pasted is the SHA-256 of this input.',
    });
    expect(hashReadout(digests, 3, { ...options, expected: 'abc123' }).summary?.tone).toBe(
      'danger',
    );
    // A correct checksum must never be reported as a mismatch because of how it was written.
    for (const expected of [`SHA256 (file.iso) = ${sha256}`, grouped(sha256, 2, ' ')]) {
      expect(hashReadout(digests, 3, { ...options, expected }).summary, expected).toEqual({
        tone: 'ok',
        text: 'Match: the hash you pasted is the SHA-256 of this input.',
      });
    }
  });

  it('lists every algorithm with the size in the title', () => {
    const [section] = hashReadout(digests, 2048, {
      format: 'hex',
      uppercase: false,
      expected: '',
    }).sections;
    expect(section?.kind === 'rows' && section.title).toBe('Hashes of 2 KB');
    expect(section?.kind === 'rows' && section.rows.map((row) => row.label)).toEqual(
      ALGORITHMS.map((algorithm) => algorithm.name),
    );
  });
});

describe('run cache', () => {
  type StartedRun = {
    input: string;
    context: RunContext;
    finish: (value: string) => void;
    fail: (error: Error) => void;
  };

  /**
   * A cache whose runs are settled by hand. Like a worker call, a run rejects
   * with an AbortError when it is told to stop.
   */
  function setUp() {
    const runs: StartedRun[] = [];
    const cache = createRunCache<string, string>(
      (input, context) =>
        new Promise((finish, fail) => {
          context.signal.addEventListener('abort', () =>
            fail(new DOMException('Cancelled', 'AbortError')),
          );
          runs.push({ input, context, finish, fail });
        }),
    );
    const run = (index: number): StartedRun => {
      const started = runs[index];
      if (!started) throw new Error(`run ${index} was never started`);
      return started;
    };
    return { cache, runs, run };
  }

  /** Lets everything that is already due to happen, happen. */
  const tick = () => new Promise<void>((resolve) => setTimeout(resolve, 0));
  const aborted = { name: 'AbortError' };

  it('carries on with the same run when the request for it is abandoned and made again', async () => {
    const { cache, runs, run } = setUp();
    // The shell abandons its request whenever an option changes, then asks again.
    const first = new AbortController();
    const abandoned = cache.get('file', first.signal);
    first.abort();
    await expect(abandoned).rejects.toMatchObject(aborted);

    const again = cache.get('file', new AbortController().signal);
    expect(runs).toHaveLength(1);
    expect(run(0).context.signal.aborted).toBe(false);
    run(0).finish('digests');
    await expect(again).resolves.toBe('digests');
  });

  it('hashes every chunk once however often the request is abandoned on the way', async () => {
    const data = Uint8Array.from({ length: 10_000 }, (_, index) => (index * 7) % 256);
    const chunksRead: number[] = [];
    const cache = createRunCache<Uint8Array, Digests>(async (bytes, { progress }) => {
      const hasher = createMultiHasher();
      for (let offset = 0; offset < bytes.length; offset += 1000) {
        chunksRead.push(offset);
        hasher.add(bytes.subarray(offset, offset + 1000));
        await progress((offset + 1000) / bytes.length);
      }
      return hasher.finish();
    });

    // Give up on every sign of progress, as when someone types while a file is hashing.
    let digests: Digests | undefined;
    let furthest = 0;
    let abandonments = 0;
    while (!digests) {
      const request = new AbortController();
      try {
        digests = await cache.get(data, request.signal, (fraction) => {
          if (fraction > furthest) {
            furthest = fraction;
            request.abort();
          }
        });
      } catch (error) {
        expect(error).toMatchObject(aborted);
        abandonments += 1;
        await tick();
      }
    }

    expect(abandonments).toBe(10);
    expect(chunksRead).toEqual([0, 1000, 2000, 3000, 4000, 5000, 6000, 7000, 8000, 9000]);
    expect(toHex(digests.sha256)).toBe(createHash('sha256').update(data).digest('hex'));
  });

  it('reuses a finished result without running or reporting progress again', async () => {
    const { cache, runs, run } = setUp();
    const first = cache.get('text', new AbortController().signal);
    run(0).finish('digests');
    await expect(first).resolves.toBe('digests');

    const reported: number[] = [];
    const second = cache.get('text', new AbortController().signal, (fraction) =>
      reported.push(fraction),
    );
    await expect(second).resolves.toBe('digests');
    expect(runs).toHaveLength(1);
    expect(reported).toEqual([]);
  });

  it('stops the run and starts another when the input changes', async () => {
    const { cache, runs, run } = setUp();
    const first = new AbortController();
    const old = cache.get('one', first.signal);
    first.abort();
    await expect(old).rejects.toMatchObject(aborted);

    const next = cache.get('two', new AbortController().signal);
    expect(run(0).context.signal.aborted).toBe(true);
    expect(runs.map((started) => started.input)).toEqual(['one', 'two']);
    run(1).finish('digests of two');
    await expect(next).resolves.toBe('digests of two');

    // Only the latest input is remembered.
    void cache.get('one', new AbortController().signal).catch(() => undefined);
    expect(runs.map((started) => started.input)).toEqual(['one', 'two', 'one']);
  });

  it('rejects whoever is still waiting when another input takes over', async () => {
    const { cache } = setUp();
    const waiting = cache.get('one', new AbortController().signal);
    void cache.get('two', new AbortController().signal).catch(() => undefined);
    await expect(waiting).rejects.toMatchObject(aborted);
  });

  it('reports progress to whoever is waiting and tells a late joiner how far it has got', async () => {
    const { cache, run } = setUp();
    const first = new AbortController();
    const seenFirst: number[] = [];
    const abandoned = cache.get('file', first.signal, (fraction) => seenFirst.push(fraction));
    expect(seenFirst).toEqual([0]);
    await run(0).context.progress(0.25);
    expect(seenFirst).toEqual([0, 0.25]);

    first.abort();
    await expect(abandoned).rejects.toMatchObject(aborted);
    const seenSecond: number[] = [];
    const joined = cache.get('file', new AbortController().signal, (fraction) =>
      seenSecond.push(fraction),
    );
    expect(seenSecond).toEqual([0.25]);
    await run(0).context.progress(0.5);
    expect(seenSecond).toEqual([0.25, 0.5]);
    expect(seenFirst).toEqual([0, 0.25]);

    run(0).finish('digests');
    await expect(joined).resolves.toBe('digests');
  });

  it('holds the run between chunks while nobody is waiting for it', async () => {
    const { cache, runs, run } = setUp();
    const first = new AbortController();
    const abandoned = cache.get('file', first.signal);
    // With somebody waiting, the run goes straight on.
    await run(0).context.progress(0.1);

    // The file is removed: the request is abandoned and no other one follows.
    first.abort();
    await expect(abandoned).rejects.toMatchObject(aborted);
    let released = false;
    const held = run(0)
      .context.progress(0.2)
      .then(() => {
        released = true;
      });
    await tick();
    expect(released).toBe(false);
    expect(run(0).context.signal.aborted).toBe(false);

    // Had it been an option that changed instead, the next request picks the run up.
    void cache.get('file', new AbortController().signal).catch(() => undefined);
    await held;
    expect(released).toBe(true);
    expect(runs).toHaveLength(1);
  });

  it('stops the run and forgets the result when cleared', async () => {
    const { cache, runs, run } = setUp();
    const first = new AbortController();
    const abandoned = cache.get('file', first.signal);
    first.abort();
    await expect(abandoned).rejects.toMatchObject(aborted);
    cache.clear();
    expect(run(0).context.signal.aborted).toBe(true);

    const second = cache.get('file', new AbortController().signal);
    expect(runs).toHaveLength(2);
    run(1).finish('digests');
    await expect(second).resolves.toBe('digests');
    cache.clear();
    void cache.get('file', new AbortController().signal).catch(() => undefined);
    expect(runs).toHaveLength(3);
  });

  it('tries again after a failure', async () => {
    const { cache, runs, run } = setUp();
    const first = cache.get('file', new AbortController().signal);
    run(0).fail(new Error('The file could not be read'));
    await expect(first).rejects.toThrow('The file could not be read');

    const second = cache.get('file', new AbortController().signal);
    expect(runs).toHaveLength(2);
    run(1).finish('digests');
    await expect(second).resolves.toBe('digests');
  });

  it('treats a run that cannot even start as a failure', async () => {
    let attempts = 0;
    const cache = createRunCache<string, string>(() => {
      attempts += 1;
      throw new Error('No worker');
    });
    await expect(cache.get('file', new AbortController().signal)).rejects.toThrow('No worker');
    await expect(cache.get('file', new AbortController().signal)).rejects.toThrow('No worker');
    expect(attempts).toBe(2);
  });

  it('starts nothing for a request that was abandoned before it was made', async () => {
    const { cache, runs } = setUp();
    const request = new AbortController();
    request.abort();
    await expect(cache.get('file', request.signal)).rejects.toMatchObject(aborted);
    expect(runs).toHaveLength(0);
  });
});
