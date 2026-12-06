import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { compareFiles, comparisonReadout, diffBytes, hexBytes, hexOffset } from './logic';

const enc = new TextEncoder();
const blob = (data: Uint8Array<ArrayBuffer> | string) =>
  new Blob([typeof data === 'string' ? enc.encode(data) : data]);
const sha = (data: Uint8Array | string) =>
  createHash('sha256')
    .update(typeof data === 'string' ? enc.encode(data) : data)
    .digest('hex');

describe('diffBytes', () => {
  it('finds the first difference and counts all of them', () => {
    expect(diffBytes(Uint8Array.of(1, 2, 3, 4), Uint8Array.of(1, 9, 3, 8))).toEqual({
      first: 1,
      count: 2,
    });
  });
  it('reports -1 when the shared length agrees', () => {
    expect(diffBytes(Uint8Array.of(1, 2), Uint8Array.of(1, 2, 3))).toEqual({ first: -1, count: 0 });
    expect(diffBytes(new Uint8Array(0), new Uint8Array(0))).toEqual({ first: -1, count: 0 });
  });
});

describe('compareFiles', () => {
  it('says identical files are identical, with the same SHA-256 as node:crypto', async () => {
    const text = 'Grüße, 世界 🌍\n'.repeat(50);
    const result = await compareFiles(blob(text), blob(text), { hashes: true });
    expect(result.identical).toBe(true);
    expect(result.firstDifference).toBeNull();
    expect(result.differingBytes).toBe(0);
    expect(result.sha256A).toBe(sha(text));
    expect(result.sha256B).toBe(sha(text));
  });

  it('treats two empty files as identical', async () => {
    const result = await compareFiles(blob(''), blob(''), { hashes: true });
    expect(result.identical).toBe(true);
    expect(result.sha256A).toBe('e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855');
  });

  it('finds the first difference at offset 0 and at the last byte', async () => {
    expect((await compareFiles(blob('abc'), blob('xbc'), { hashes: false })).firstDifference).toBe(
      0,
    );
    const last = await compareFiles(blob('abcd'), blob('abce'), { hashes: false });
    expect(last.firstDifference).toBe(3);
    expect(last.differingBytes).toBe(1);
    expect(last.sha256A).toBeNull();
  });

  it('finds a difference across chunk boundaries and counts every differing byte', async () => {
    const a = new Uint8Array(10_000).map((_, i) => i % 251);
    const b = a.slice();
    b[4097] = (b[4097] ?? 0) ^ 0xff;
    b[9999] = (b[9999] ?? 0) ^ 1;
    const progress: number[] = [];
    const result = await compareFiles(
      blob(a),
      blob(b),
      { hashes: true },
      (f) => {
        progress.push(f);
      },
      undefined,
      1024,
    );
    expect(result.firstDifference).toBe(4097);
    expect(result.differingBytes).toBe(2);
    expect(result.sha256A).toBe(sha(a));
    expect(result.sha256B).toBe(sha(b));
    expect(progress.at(-1)).toBe(1);
    expect(progress.length).toBe(10);
    expect(result.contextStart).toBe(4089);
    expect(result.contextA.length).toBe(17);
    expect(result.contextA[8]).toBe(a[4097]);
    expect(result.contextB[8]).toBe(b[4097]);
  });

  it('reports a file that is a prefix of the other as differing where the shorter ends', async () => {
    const result = await compareFiles(blob('hello'), blob('hello world'), { hashes: false });
    expect(result.identical).toBe(false);
    expect(result.firstDifference).toBe(5);
    expect(result.differingBytes).toBe(0);
    expect(result.contextA.length).toBe(5);
    expect(result.contextB.length).toBe(11);
  });

  it('handles one empty file', async () => {
    const result = await compareFiles(blob(''), blob('x'), { hashes: false });
    expect(result.firstDifference).toBe(0);
    expect(result.contextA.length).toBe(0);
  });

  it('compares a large pair without holding them whole', async () => {
    const big = new Uint8Array(9 * 1024 * 1024);
    const other = big.slice();
    other[8 * 1024 * 1024 + 3] = 7;
    const result = await compareFiles(blob(big), blob(other), { hashes: false });
    expect(result.firstDifference).toBe(8 * 1024 * 1024 + 3);
  });

  it('stops when aborted', async () => {
    const controller = new AbortController();
    controller.abort();
    await expect(
      compareFiles(blob('a'), blob('b'), { hashes: false }, undefined, controller.signal),
    ).rejects.toThrow();
  });

  it('explains an unreadable file', async () => {
    const broken = {
      size: 4,
      slice: () => ({
        arrayBuffer: () => Promise.reject(new Error('NotReadableError')),
      }),
    } as unknown as Blob;
    await expect(compareFiles(broken, blob('abcd'), { hashes: false })).rejects.toThrow(
      'One of the files could not be read.',
    );
  });
});

describe('formatting', () => {
  it('formats offsets and marks the differing byte', () => {
    expect(hexOffset(0)).toBe('0x00000000');
    expect(hexOffset(4097)).toBe('0x00001001');
    expect(hexBytes(Uint8Array.of(0, 15, 255), 1)).toBe('00 [0f] ff');
  });

  it('builds readouts for both outcomes', async () => {
    const same = comparisonReadout(await compareFiles(blob('a'), blob('a'), { hashes: true }), {
      a: 'a.bin',
      b: 'b.bin',
    });
    expect(same.summary?.text).toBe('The files are identical: every byte matches.');
    expect(JSON.stringify(same)).toContain('SHA-256 of a.bin');

    const diff = comparisonReadout(
      await compareFiles(blob('abc'), blob('abd'), { hashes: false }),
      { a: 'a.bin', b: 'b.bin' },
    );
    expect(diff.summary?.text).toBe('The files differ. The first difference is at byte 2.');
    expect(JSON.stringify(diff)).toContain('61 62 [63]');
    expect(JSON.stringify(diff)).not.toContain('SHA-256');

    const prefix = comparisonReadout(await compareFiles(blob(''), blob('abc'), { hashes: false }), {
      a: 'a',
      b: 'b',
    });
    expect(prefix.summary?.text).toContain('matches the start of the longer one');
    expect(JSON.stringify(prefix)).toContain('(end of file)');
  });
});

describe('review probes', () => {
  it('agrees with a naive comparison for odd chunk sizes and Unicode content', async () => {
    const a = enc.encode('naïve café 😀 日本語 — the same until here, then ✓');
    const b = enc.encode('naïve café 😀 日本語 — the same until here, then ✗ and more');
    let first = -1;
    let count = 0;
    for (let i = 0; i < Math.min(a.length, b.length); i++) {
      if (a[i] !== b[i]) {
        if (first < 0) first = i;
        count++;
      }
    }
    for (const chunk of [1, 3, 7, 64]) {
      const result = await compareFiles(
        blob(a),
        blob(b),
        { hashes: true },
        undefined,
        undefined,
        chunk,
      );
      expect(result.firstDifference).toBe(first);
      expect(result.differingBytes).toBe(count);
      expect(result.sha256A).toBe(sha(a));
      expect(result.sha256B).toBe(sha(b));
      expect(result.contextA[first - result.contextStart]).toBe(a[first]);
    }
  });

  it('reports an empty file against a non-empty one as differing at byte 0', async () => {
    const result = await compareFiles(blob(''), blob('x'), { hashes: false });
    expect(result.firstDifference).toBe(0);
    expect(result.identical).toBe(false);
    expect(comparisonReadout(result, { a: 'a', b: 'b' }).summary?.tone).toBe('warn');
  });
});
