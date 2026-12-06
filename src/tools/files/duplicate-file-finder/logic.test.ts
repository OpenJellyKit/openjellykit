import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { abortError } from '@/lib/errors';
import {
  findDuplicates,
  hashBlob,
  isHidden,
  MAX_TABLE_ROWS,
  reclaimableBytes,
  scanCsv,
  scanReadout,
  sizeBuckets,
  type ScanItem,
} from './logic';

const enc = new TextEncoder();
const sha = (text: string) => createHash('sha256').update(enc.encode(text)).digest('hex');
const all = { skipEmpty: false, skipHidden: false };

/** Items with real contents, hashed as the worker would. */
function fixture(files: Record<string, string>) {
  const entries = Object.entries(files);
  const items: ScanItem[] = entries.map(([path, text]) => ({
    path,
    size: enc.encode(text).length,
  }));
  const hashed: number[] = [];
  const hash = async (index: number) => {
    hashed.push(index);
    return hashBlob(new Blob([enc.encode(entries[index]?.[1] ?? '')]));
  };
  return { items, hash, hashed };
}

describe('hashBlob', () => {
  it('matches node:crypto, including across chunks and for empty input', async () => {
    const text = 'naïve café 🍰 日本語 '.repeat(500);
    const seen: number[] = [];
    expect(
      await hashBlob(
        new Blob([enc.encode(text)]),
        (bytes) => {
          seen.push(bytes);
        },
        1000,
      ),
    ).toBe(sha(text));
    expect(seen.at(-1)).toBe(enc.encode(text).length);
    expect(await hashBlob(new Blob([]))).toBe(sha(''));
  });

  it('explains a file that cannot be read', async () => {
    const broken = {
      size: 3,
      slice: () => ({ arrayBuffer: () => Promise.reject(new Error('gone')) }),
    } as unknown as Blob;
    await expect(hashBlob(broken)).rejects.toThrow('This file could not be read.');
  });
});

describe('sizeBuckets and options', () => {
  it('keeps only sizes that more than one file shares', () => {
    const items = [
      { path: 'a', size: 3 },
      { path: 'b', size: 4 },
      { path: 'c', size: 3 },
    ];
    expect(sizeBuckets(items, all)).toEqual({ considered: 3, buckets: [[0, 2]] });
  });

  it('skips empty and hidden files when asked', () => {
    const items = [
      { path: 'x/.DS_Store', size: 6 },
      { path: 'y/.DS_Store', size: 6 },
      { path: '.git/config', size: 6 },
      { path: 'e1', size: 0 },
      { path: 'e2', size: 0 },
    ];
    expect(sizeBuckets(items, { skipEmpty: true, skipHidden: true })).toEqual({
      considered: 0,
      buckets: [],
    });
    expect(sizeBuckets(items, all).buckets).toEqual([
      [0, 1, 2],
      [3, 4],
    ]);
  });

  it('recognises hidden paths', () => {
    expect(isHidden('photos/.thumbs/a.jpg')).toBe(true);
    expect(isHidden('.env')).toBe(true);
    expect(isHidden('photos/a.jpg')).toBe(false);
    expect(isHidden('a..b')).toBe(false);
  });
});

describe('findDuplicates', () => {
  it('groups identical content regardless of name, and never reads unique sizes', async () => {
    const { items, hash, hashed } = fixture({
      'a/report.pdf': 'same bytes',
      'b/copy of report.pdf': 'same bytes',
      'c/other.pdf': 'diff bytes', // same size, different content
      'unique.txt': 'only one of this length',
      'ünïcödé 🎉.txt': 'same bytes',
    });
    const result = await findDuplicates(items, all, hash);
    expect(result.groups).toHaveLength(1);
    expect(result.groups[0]?.members.map((i) => items[i]?.path)).toEqual([
      'a/report.pdf',
      'b/copy of report.pdf',
      'ünïcödé 🎉.txt',
    ]);
    expect(result.groups[0]?.digest).toBe(sha('same bytes'));
    expect(hashed).not.toContain(3);
    expect(result.hashed).toBe(4);
    expect(reclaimableBytes(result.groups)).toBe(20);
  });

  it('sorts groups by reclaimable space, largest first', async () => {
    const { items, hash } = fixture({
      s1: 'ab',
      s2: 'ab',
      s3: 'ab',
      s4: 'ab',
      l1: 'abcdefghij',
      l2: 'abcdefghij',
    });
    const result = await findDuplicates(items, all, hash);
    expect(result.groups.map((g) => g.size)).toEqual([10, 2]);
  });

  it('reports no groups for one file or none', async () => {
    expect((await findDuplicates([], all, async () => 'x')).groups).toEqual([]);
    expect((await findDuplicates([{ path: 'a', size: 1 }], all, async () => 'x')).groups).toEqual(
      [],
    );
  });

  it('leaves out and names files that cannot be read', async () => {
    const items = [
      { path: 'a', size: 2 },
      { path: 'b', size: 2 },
      { path: 'c', size: 2 },
    ];
    const result = await findDuplicates(items, all, async (index) => {
      if (index === 1) throw new Error('unreadable');
      return 'same';
    });
    expect(result.unreadable).toEqual(['b']);
    expect(result.groups[0]?.members).toEqual([0, 2]);
  });

  it('stops on abort instead of treating it as an unreadable file', async () => {
    const items = [
      { path: 'a', size: 2 },
      { path: 'b', size: 2 },
    ];
    await expect(
      findDuplicates(items, all, async () => {
        throw abortError();
      }),
    ).rejects.toThrow();
  });

  it('reports byte progress across the files it reads', async () => {
    const items = [
      { path: 'a', size: 100 },
      { path: 'b', size: 100 },
      { path: 'c', size: 5 },
    ];
    const calls: [number, number][] = [];
    await findDuplicates(
      items,
      all,
      async (_, onBytes) => {
        onBytes(50);
        return 'd';
      },
      (done, total) => calls.push([done, total]),
    );
    expect(calls).toContainEqual([50, 200]);
    expect(calls).toContainEqual([150, 200]);
    expect(calls.at(-1)).toEqual([200, 200]);
  });

  it('handles thousands of files', async () => {
    const items = Array.from({ length: 5000 }, (_, i) => ({ path: `f${i}`, size: i % 50 }));
    const result = await findDuplicates(items, all, async (i) => `h${i % 100}`);
    // Sizes repeat every 50 and digests every 100, so each size holds two digest groups.
    expect(result.groups).toHaveLength(100);
    expect(result.groups.every((g) => g.members.length === 50)).toBe(true);
    const readout = scanReadout(items, result);
    const table = readout.sections.find((section) => section.kind === 'table');
    expect(table && 'rows' in table ? table.rows.length : 0).toBe(MAX_TABLE_ROWS);
    expect(JSON.stringify(readout)).toContain('Only the first 500 rows are shown.');
  });
});

describe('readout and CSV', () => {
  it('summarises duplicates and the space they take', async () => {
    const { items, hash } = fixture({ 'a.txt': 'hello', 'b.txt': 'hello', '.h': 'hello' });
    const result = await findDuplicates(items, { skipEmpty: true, skipHidden: true }, hash);
    const readout = scanReadout(items, result);
    expect(readout.summary?.text).toBe(
      'Found 1 group of identical files: 1 extra copy, taking 5 B.',
    );
    expect(JSON.stringify(readout)).toContain('1 file skipped because it is empty or hidden.');
  });

  it('says so when there are none', async () => {
    const { items, hash } = fixture({ a: 'x', b: 'y' });
    const readout = scanReadout(items, await findDuplicates(items, all, hash));
    expect(readout.summary).toEqual({ tone: 'ok', text: 'No duplicates among 2 files.' });
  });

  it('writes a CSV that quotes commas and defuses formulas', async () => {
    const { items, hash } = fixture({ 'a, "quoted".txt': 'zz', '=SUM(A1).txt': 'zz' });
    const csv = scanCsv(items, await findDuplicates(items, all, hash));
    const lines = csv.trimEnd().split('\r\n');
    expect(lines[0]).toBe('group,path,size_bytes,sha256');
    expect(lines).toContain(`1,"a, ""quoted"".txt",2,${sha('zz')}`);
    expect(lines).toContain(`1,'=SUM(A1).txt,2,${sha('zz')}`);
  });
});

describe('review probes', () => {
  it('keeps same-size files with different content apart, with Unicode paths', async () => {
    const { items, hash } = fixture({
      'фото/a.txt': 'abcd',
      'фото/b.txt': 'abce',
      '照片/c.txt': 'abcd',
      'd.txt': 'xyzw',
    });
    const result = await findDuplicates(items, all, hash);
    expect(result.groups).toHaveLength(1);
    expect(result.groups[0]?.members.map((i) => items[i]?.path).sort()).toEqual(
      ['фото/a.txt', '照片/c.txt'].sort(),
    );
    expect(result.hashed).toBe(4);
  });

  it('defuses every formula trigger in the CSV', async () => {
    const { items, hash } = fixture({ '-cmd': 'x', '@sum': 'x', '+1': 'x', 'a"b': 'x' });
    const csv = scanCsv(items, await findDuplicates(items, all, hash));
    for (const line of csv.trimEnd().split('\r\n').slice(1)) {
      const cell = line.split(',')[1] ?? '';
      expect(cell).not.toMatch(/^[=+\-@]/);
    }
    expect(csv).toContain('"a""b"');
  });
});
