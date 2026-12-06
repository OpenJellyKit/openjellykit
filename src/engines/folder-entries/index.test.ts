import { describe, expect, it } from 'vitest';
import { cleanPath, scanFromFiles, walkEntries, type EntryLike } from '.';

function fileEntry(fullPath: string, size: number, fail = false): EntryLike {
  return {
    isFile: true,
    isDirectory: false,
    fullPath,
    file: (ok, reject) => (fail ? reject(new Error('gone')) : ok({ size })),
  };
}

function dirEntry(fullPath: string, children: EntryLike[], batch = 2, fail = false): EntryLike {
  return {
    isFile: false,
    isDirectory: true,
    fullPath,
    createReader: () => {
      let at = 0;
      return {
        readEntries: (ok, reject) => {
          if (fail) return reject(new Error('denied'));
          const next = children.slice(at, at + batch);
          at += batch;
          ok(next);
        },
      };
    },
  };
}

const tree = dirEntry('/project', [
  fileEntry('/project/README.md', 10),
  dirEntry('/project/src', [fileEntry('/project/src/a.ts', 1), fileEntry('/project/src/b.ts', 2)]),
  dirEntry('/project/empty', []),
  fileEntry('/project/Zoë 🦊.txt', 3),
]);

describe('walkEntries', () => {
  it('lists every file and folder, reading directories in batches', async () => {
    const scan = await walkEntries([tree], { limit: 100 });
    expect(scan.files).toEqual([
      { path: 'project/README.md', size: 10 },
      { path: 'project/src/a.ts', size: 1 },
      { path: 'project/src/b.ts', size: 2 },
      { path: 'project/Zoë 🦊.txt', size: 3 },
    ]);
    expect(scan.folders).toEqual(['project', 'project/src', 'project/empty']);
    expect(scan.overLimit).toBe(false);
  });

  it('stops at the limit', async () => {
    const scan = await walkEntries([tree], { limit: 2 });
    expect(scan.overLimit).toBe(true);
    expect(scan.files).toHaveLength(2);
  });

  it('counts what cannot be read and carries on', async () => {
    const scan = await walkEntries(
      [fileEntry('/a', 1, true), dirEntry('/d', [], 1, true), fileEntry('/b', 2)],
      { limit: 10 },
    );
    expect(scan.unreadable).toBe(2);
    expect(scan.files).toEqual([{ path: 'b', size: 2 }]);
  });

  it('survives a very deep tree', async () => {
    let node: EntryLike = fileEntry('/leaf', 1);
    for (let depth = 0; depth < 20_000; depth++) node = dirEntry(`/d${depth}`, [node]);
    const scan = await walkEntries([node], { limit: 10 });
    expect(scan.files).toHaveLength(1);
    expect(scan.folders).toHaveLength(20_000);
  });

  it('stops when cancelled', async () => {
    const controller = new AbortController();
    controller.abort();
    await expect(walkEntries([tree], { limit: 10, signal: controller.signal })).rejects.toThrow();
  });
});

describe('scanFromFiles', () => {
  it('uses the relative path and infers folders', () => {
    const scan = scanFromFiles([
      { name: 'a.ts', size: 1, webkitRelativePath: 'project/src/a.ts' },
      { name: 'loose.txt', size: 2, webkitRelativePath: '' },
    ]);
    expect(scan.files.map((f) => f.path)).toEqual(['project/src/a.ts', 'loose.txt']);
    expect(scan.folders.sort()).toEqual(['project', 'project/src']);
  });

  it('handles no files', () => {
    expect(scanFromFiles([])).toEqual({ files: [], folders: [], unreadable: 0, overLimit: false });
  });
});

describe('cleanPath', () => {
  it('drops leading and trailing slashes', () => {
    expect(cleanPath('/a/b/')).toBe('a/b');
    expect(cleanPath('')).toBe('');
  });
});
