import { crc32 as zlibCrc32, deflateRawSync } from 'node:zlib';
import { strToU8, zipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { ToolError } from '@/lib/errors';
import {
  buildSampleArchive,
  buildTreeRows,
  bytesReader,
  crc32,
  decodeCp437,
  decodeDosTime,
  decodeName,
  describePreview,
  filterRows,
  formatDosTime,
  formatSaved,
  hexDump,
  readEntry,
  readZipListing,
  sniffImage,
  spaceSaved,
  summarise,
  summaryReadout,
  type ZipEntry,
} from './logic';
import { s } from './strings';

const enc = new TextEncoder();

function listing(bytes: Uint8Array) {
  return readZipListing(bytesReader(bytes), bytes.length);
}

async function expectToolError(promise: Promise<unknown>, message: string) {
  const error = await promise.then(
    () => null,
    (caught: unknown) => caught,
  );
  expect(error).toBeInstanceOf(ToolError);
  expect((error as ToolError).message).toBe(message);
}

type HandEntry = {
  name: Uint8Array;
  data: Uint8Array;
  flags?: number;
  method?: 0 | 8;
  zip64?: boolean;
  crc?: number;
  declaredSize?: number;
  external?: number;
};

/** A minimal ZIP writer independent of the code under test, for cases fflate will not produce. */
function handZip(
  entries: HandEntry[],
  options: { prefix?: number; comment?: Uint8Array; zip64?: boolean } = {},
): Uint8Array {
  const chunks: number[] = [];
  const push16 = (v: number) => chunks.push(v & 0xff, (v >>> 8) & 0xff);
  const push32 = (v: number) => {
    push16(v & 0xffff);
    push16(Math.floor(v / 0x10000) & 0xffff);
  };
  const push64 = (v: number) => {
    push32(v % 0x1_0000_0000);
    push32(Math.floor(v / 0x1_0000_0000));
  };
  const pushBytes = (b: Uint8Array) => chunks.push(...b);
  for (let i = 0; i < (options.prefix ?? 0); i++) chunks.push(0x4d);
  const base = options.prefix ?? 0;
  const offsets: number[] = [];
  const packedData: Uint8Array[] = [];
  for (const entry of entries) {
    offsets.push(chunks.length - base);
    const packed = entry.method === 8 ? new Uint8Array(deflateRawSync(entry.data)) : entry.data;
    packedData.push(packed);
    push32(0x04034b50);
    push16(20);
    push16(entry.flags ?? 0);
    push16(entry.method ?? 0);
    push16(0x6000); // 12:00
    push16(((2020 - 1980) << 9) | (2 << 5) | 29); // 2020-02-29
    push32(entry.crc ?? zlibCrc32(entry.data));
    push32(packed.length);
    push32(entry.declaredSize ?? entry.data.length);
    push16(entry.name.length);
    push16(0);
    pushBytes(entry.name);
    pushBytes(packed);
  }
  const directoryStart = chunks.length - base;
  for (const [i, entry] of entries.entries()) {
    const packed = packedData[i]!;
    push32(0x02014b50);
    push16(20);
    push16(entry.zip64 ? 45 : 20);
    push16(entry.flags ?? 0);
    push16(entry.method ?? 0);
    push16(0x6000);
    push16(((2020 - 1980) << 9) | (2 << 5) | 29);
    push32(entry.crc ?? zlibCrc32(entry.data));
    push32(entry.zip64 ? 0xffffffff : packed.length);
    push32(entry.zip64 ? 0xffffffff : (entry.declaredSize ?? entry.data.length));
    push16(entry.name.length);
    push16(entry.zip64 ? 4 + 24 : 0);
    push16(0);
    push16(0);
    push16(0);
    push32(entry.external ?? 0);
    push32(entry.zip64 ? 0xffffffff : offsets[i]!);
    pushBytes(entry.name);
    if (entry.zip64) {
      push16(0x0001);
      push16(24);
      push64(entry.declaredSize ?? entry.data.length);
      push64(packed.length);
      push64(offsets[i]!);
    }
  }
  const directoryEnd = chunks.length - base;
  const directorySize = directoryEnd - directoryStart;
  if (options.zip64) {
    push32(0x06064b50);
    push64(44);
    push16(45);
    push16(45);
    push32(0);
    push32(0);
    push64(entries.length);
    push64(entries.length);
    push64(directorySize);
    push64(directoryStart);
    push32(0x07064b50);
    push32(0);
    push64(directoryEnd);
    push32(1);
  }
  const comment = options.comment ?? new Uint8Array();
  push32(0x06054b50);
  push16(0);
  push16(0);
  push16(options.zip64 ? 0xffff : entries.length);
  push16(options.zip64 ? 0xffff : entries.length);
  push32(options.zip64 ? 0xffffffff : directorySize);
  push32(options.zip64 ? 0xffffffff : directoryStart);
  push16(comment.length);
  pushBytes(comment);
  return new Uint8Array(chunks);
}

const fixture = zipSync(
  {
    'docs/readme.txt': strToU8('Hello, archive.\n'.repeat(50)),
    'docs/guide/intro.md': strToU8('# Intro\n'),
    'docs/empty/': new Uint8Array(),
    'file10.txt': strToU8('ten'),
    'file2.txt': strToU8('two'),
    'naïve 東京 🎉.txt': strToU8('unicode'),
  },
  { mtime: new Date(2024, 2, 9, 14, 5, 30) },
);

describe('readZipListing', () => {
  it('lists every entry with sizes, dates and folders', async () => {
    const result = await listing(fixture);
    expect(result.zip64).toBe(false);
    expect(result.prefixBytes).toBe(0);
    expect(result.comment).toBe('');
    const byPath = new Map(result.entries.map((e) => [e.path, e]));
    expect([...byPath.keys()].sort()).toEqual(
      [
        'docs/empty',
        'docs/guide/intro.md',
        'docs/readme.txt',
        'file10.txt',
        'file2.txt',
        'naïve 東京 🎉.txt',
      ].sort(),
    );
    const readme = byPath.get('docs/readme.txt')!;
    expect(readme.size).toBe(800);
    expect(readme.compressedSize).toBeLessThan(100);
    expect(readme.method).toBe(8);
    expect(readme.crc32).toBe(zlibCrc32(strToU8('Hello, archive.\n'.repeat(50))));
    expect(readme.modified).toEqual({
      year: 2024,
      month: 3,
      day: 9,
      hour: 14,
      minute: 5,
      second: 30,
    });
    expect(byPath.get('docs/empty')!.isFolder).toBe(true);
    expect(byPath.get('file2.txt')!.isFolder).toBe(false);
  });

  it('reads an empty archive', async () => {
    const empty = zipSync({});
    expect(empty.length).toBe(22);
    const result = await listing(empty);
    expect(result.entries).toEqual([]);
  });

  it('reads the archive comment, even one that contains the end-of-archive signature', async () => {
    const trap = new Uint8Array([
      ...enc.encode('note '),
      0x50,
      0x4b,
      0x05,
      0x06,
      ...enc.encode(' end'),
    ]);
    const bytes = handZip([{ name: enc.encode('a.txt'), data: enc.encode('A') }], {
      comment: trap,
    });
    const result = await listing(bytes);
    expect(result.entries.map((e) => e.path)).toEqual(['a.txt']);
    expect(result.comment).toContain('note');
  });

  it('accepts a comment of the maximum length', async () => {
    const comment = new Uint8Array(0xffff).fill(0x41);
    const bytes = handZip([{ name: enc.encode('a.txt'), data: enc.encode('A') }], { comment });
    const result = await listing(bytes);
    expect(result.comment.length).toBe(0xffff);
  });

  it('adjusts for data in front of the archive (self-extracting stub)', async () => {
    const bytes = handZip(
      [
        { name: enc.encode('a.txt'), data: enc.encode('first') },
        { name: enc.encode('b.txt'), data: enc.encode('second'), method: 8 },
      ],
      { prefix: 1000 },
    );
    const result = await listing(bytes);
    expect(result.prefixBytes).toBe(1000);
    const b = result.entries[1]!;
    const data = await readEntry(bytesReader(bytes), bytes.length, b);
    expect(new TextDecoder().decode(data)).toBe('second');
  });

  it('reads ZIP64 records and extra fields', async () => {
    const bytes = handZip(
      [
        { name: enc.encode('big.bin'), data: enc.encode('pretend this is huge'), zip64: true },
        { name: enc.encode('small.txt'), data: enc.encode('small'), zip64: true, method: 8 },
      ],
      { zip64: true },
    );
    const result = await listing(bytes);
    expect(result.zip64).toBe(true);
    expect(result.entries.map((e) => [e.path, e.size])).toEqual([
      ['big.bin', 20],
      ['small.txt', 5],
    ]);
    const data = await readEntry(bytesReader(bytes), bytes.length, result.entries[1]!);
    expect(new TextDecoder().decode(data)).toBe('small');
  });

  it('reads ZIP64 behind a self-extracting stub', async () => {
    const bytes = handZip([{ name: enc.encode('x.txt'), data: enc.encode('x'), zip64: true }], {
      zip64: true,
      prefix: 300,
    });
    const result = await listing(bytes);
    expect(result.prefixBytes).toBe(300);
    const data = await readEntry(bytesReader(bytes), bytes.length, result.entries[0]!);
    expect(new TextDecoder().decode(data)).toBe('x');
  });

  it('decodes names: UTF-8 flag, unflagged UTF-8 and code page 437', async () => {
    const bytes = handZip([
      { name: enc.encode('flagged-é.txt'), data: enc.encode('1'), flags: 0x0800 },
      { name: enc.encode('unflagged-ü.txt'), data: enc.encode('2') },
      {
        name: new Uint8Array([0x63, 0x61, 0x66, 0x82, 0x2e, 0x74, 0x78, 0x74]),
        data: enc.encode('3'),
      },
      { name: enc.encode('win\\path\\file.txt'), data: enc.encode('4') },
    ]);
    const result = await listing(bytes);
    expect(result.entries.map((e) => e.path)).toEqual([
      'flagged-é.txt',
      'unflagged-ü.txt',
      'café.txt',
      'win/path/file.txt',
    ]);
  });

  it('treats an empty entry with the DOS directory attribute as a folder', async () => {
    const bytes = handZip([{ name: enc.encode('folder'), data: new Uint8Array(), external: 0x10 }]);
    const result = await listing(bytes);
    expect(result.entries[0]!.isFolder).toBe(true);
  });

  it('marks encrypted entries', async () => {
    const bytes = handZip([{ name: enc.encode('secret.txt'), data: enc.encode('xx'), flags: 1 }]);
    const result = await listing(bytes);
    expect(result.entries[0]!.encrypted).toBe(true);
    await expectToolError(
      readEntry(bytesReader(bytes), bytes.length, result.entries[0]!),
      s.encrypted,
    );
  });

  it('refuses a file that is not a ZIP', async () => {
    await expectToolError(listing(enc.encode('just some text, not an archive at all')), s.notZip);
    await expectToolError(listing(new Uint8Array()), s.notZip);
    await expectToolError(listing(new Uint8Array(10)), s.notZip);
  });

  it('refuses a truncated archive', async () => {
    // Drop the front half: the directory now points past where data begins.
    const cut = fixture.subarray(fixture.length - 200);
    await expectToolError(listing(cut), s.truncated);
  });

  it('refuses a split archive', async () => {
    const bytes = handZip([{ name: enc.encode('a'), data: enc.encode('a') }]);
    const eocd = bytes.length - 22;
    bytes[eocd + 4] = 1;
    await expectToolError(listing(bytes), s.split);
  });

  it('refuses a directory whose records are damaged', async () => {
    const bytes = handZip([
      { name: enc.encode('a'), data: enc.encode('a') },
      { name: enc.encode('b'), data: enc.encode('b') },
    ]);
    const result = await listing(bytes);
    expect(result.entries).toHaveLength(2);
    // Corrupt the second central record's signature.
    const second = bytes.length - 22 - (46 + 1);
    bytes[second] = 0;
    await expectToolError(listing(bytes), s.badDirectory);
  });

  it('enforces the entry and directory limits', async () => {
    const files: Record<string, Uint8Array> = {};
    for (let i = 0; i < 30; i++) files[`f${i}.txt`] = strToU8(String(i));
    const bytes = zipSync(files);
    await expectToolError(
      readZipListing(bytesReader(bytes), bytes.length, { maxEntries: 29, maxDirectoryBytes: 1e9 }),
      s.tooManyEntries('29'),
    );
    await expectToolError(
      readZipListing(bytesReader(bytes), bytes.length, { maxEntries: 100, maxDirectoryBytes: 100 }),
      s.directoryTooLarge('100 B'),
    );
  });

  it('lists a large archive quickly', async () => {
    const files: Record<string, Uint8Array> = {};
    for (let i = 0; i < 5000; i++) files[`dir${i % 50}/file-${i}.txt`] = strToU8(`#${i}`);
    const bytes = zipSync(files, { level: 0 });
    const started = performance.now();
    const result = await listing(bytes);
    const rows = buildTreeRows(result.entries);
    expect(performance.now() - started).toBeLessThan(2000);
    expect(result.entries).toHaveLength(5000);
    expect(rows.filter((r) => r.kind === 'folder')).toHaveLength(50);
  });
});

describe('readEntry', () => {
  it('unpacks deflated and stored entries, checking the CRC', async () => {
    const result = await listing(fixture);
    const readme = result.entries.find((e) => e.path === 'docs/readme.txt')!;
    const data = await readEntry(bytesReader(fixture), fixture.length, readme);
    expect(new TextDecoder().decode(data)).toBe('Hello, archive.\n'.repeat(50));

    const stored = zipSync({ 'a.bin': new Uint8Array([1, 2, 3]) }, { level: 0 });
    const entry = (await listing(stored)).entries[0]!;
    expect(entry.method).toBe(0);
    expect([...(await readEntry(bytesReader(stored), stored.length, entry))]).toEqual([1, 2, 3]);
  });

  it('reads an empty file', async () => {
    const bytes = zipSync({ 'empty.txt': new Uint8Array() });
    const entry = (await listing(bytes)).entries[0]!;
    expect((await readEntry(bytesReader(bytes), bytes.length, entry)).length).toBe(0);
  });

  it('reports a CRC mismatch', async () => {
    const bytes = handZip([{ name: enc.encode('a.txt'), data: enc.encode('hello'), crc: 1234 }]);
    const entry = (await listing(bytes)).entries[0]!;
    await expectToolError(readEntry(bytesReader(bytes), bytes.length, entry), s.crcMismatch);
  });

  it('stops a stream that unpacks past its declared size (zip bomb)', async () => {
    const bomb = new Uint8Array(4 * 1024 * 1024);
    const bytes = handZip([
      { name: enc.encode('bomb'), data: bomb, method: 8, declaredSize: 1000 },
    ]);
    const entry = (await listing(bytes)).entries[0]!;
    expect(entry.size).toBe(1000);
    await expectToolError(readEntry(bytesReader(bytes), bytes.length, entry), s.sizeMismatch);
  });

  it('reports a declared size larger than the data', async () => {
    const bytes = handZip([
      { name: enc.encode('a'), data: enc.encode('abc'), method: 8, declaredSize: 10 },
    ]);
    const entry = (await listing(bytes)).entries[0]!;
    await expectToolError(readEntry(bytesReader(bytes), bytes.length, entry), s.sizeMismatch);
  });

  it('reports damaged compressed data', async () => {
    const bytes = handZip([
      { name: enc.encode('a'), data: enc.encode('a'.repeat(100)), method: 8 },
    ]);
    const entry = (await listing(bytes)).entries[0]!;
    const dataStart = 30 + 1;
    for (let i = dataStart; i < dataStart + entry.compressedSize; i++) bytes[i] = 0xff;
    const error = await readEntry(bytesReader(bytes), bytes.length, entry).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ToolError);
    expect([s.corruptData, s.sizeMismatch, s.crcMismatch]).toContain((error as ToolError).message);
  });

  it('refuses entries over the preview limit and unknown methods', async () => {
    const result = await listing(fixture);
    const readme = result.entries.find((e) => e.path === 'docs/readme.txt')!;
    await expectToolError(
      readEntry(bytesReader(fixture), fixture.length, readme, { maxBytes: 100 }),
      s.tooLargeToPreview('800 B', '100 B'),
    );
    const bzip: ZipEntry = { ...readme, method: 12 };
    await expectToolError(
      readEntry(bytesReader(fixture), fixture.length, bzip),
      s.unsupportedMethod('bzip2'),
    );
    expect(s.methodName(77)).toBe('method 77');
  });

  it('refuses a packed size far beyond the preview limit before reading it', async () => {
    const result = await listing(fixture);
    const readme = result.entries.find((e) => e.path === 'docs/readme.txt')!;
    const hostile: ZipEntry = { ...readme, size: 10, compressedSize: 3 * 1024 ** 3 };
    const requested: number[] = [];
    const reader = (offset: number, length: number) => {
      requested.push(length);
      return Promise.resolve(new Uint8Array(length > 1024 ** 2 ? 0 : length));
    };
    await expectToolError(readEntry(reader, 4 * 1024 ** 3, hostile), s.sizeMismatch);
    expect(Math.max(0, ...requested)).toBeLessThanOrEqual(1024);
  });

  it('reports a local header that is not where the directory says', async () => {
    const result = await listing(fixture);
    const moved: ZipEntry = { ...result.entries[0]!, localHeaderOffset: 5 };
    await expectToolError(readEntry(bytesReader(fixture), fixture.length, moved), s.badLocalHeader);
    const past: ZipEntry = { ...result.entries[0]!, localHeaderOffset: fixture.length - 4 };
    await expectToolError(readEntry(bytesReader(fixture), fixture.length, past), s.badLocalHeader);
  });

  it('stops when cancelled', async () => {
    const result = await listing(fixture);
    const controller = new AbortController();
    controller.abort();
    await expect(
      readEntry(bytesReader(fixture), fixture.length, result.entries[0]!, {
        signal: controller.signal,
      }),
    ).rejects.toThrow();
  });
});

describe('crc32', () => {
  it('matches known values and zlib', () => {
    expect(crc32(enc.encode('123456789'))).toBe(0xcbf43926);
    expect(crc32(new Uint8Array())).toBe(0);
    const big = new Uint8Array(100_000).map((_, i) => (i * 31) & 0xff);
    expect(crc32(big)).toBe(zlibCrc32(big));
    expect(crc32(enc.encode('🎉 東京'))).toBe(zlibCrc32(enc.encode('🎉 東京')));
  });
});

describe('names and dates', () => {
  it('has a full code page 437 table', () => {
    const all = decodeCp437(new Uint8Array(256).map((_, i) => i));
    expect([...all.slice(128)]).toHaveLength(128);
    expect(decodeCp437(new Uint8Array([0x80, 0x81, 0xe1, 0xff, 0x41]))).toBe('Çüß A');
    expect(decodeName(new Uint8Array([0x8e]), false)).toBe('Ä');
    expect(decodeName(enc.encode('日本'), true)).toBe('日本');
  });

  it('decodes and validates MS-DOS dates', () => {
    expect(decodeDosTime(0x6000, ((2020 - 1980) << 9) | (2 << 5) | 29)).toEqual({
      year: 2020,
      month: 2,
      day: 29,
      hour: 12,
      minute: 0,
      second: 0,
    });
    expect(decodeDosTime(0, ((2021 - 1980) << 9) | (2 << 5) | 29)).toBeNull();
    expect(decodeDosTime(0, 0)).toBeNull();
    expect(decodeDosTime((24 << 11) | 0, (44 << 9) | (1 << 5) | 1)).toBeNull();
    expect(decodeDosTime((23 << 11) | (59 << 5) | 29, (127 << 9) | (12 << 5) | 31)).toEqual({
      year: 2107,
      month: 12,
      day: 31,
      hour: 23,
      minute: 59,
      second: 58,
    });
    expect(formatDosTime({ year: 2024, month: 3, day: 9, hour: 4, minute: 5, second: 0 })).toBe(
      '2024-03-09 04:05',
    );
    expect(formatDosTime(null)).toBe(s.noDate);
  });

  it('computes space saved', () => {
    expect(spaceSaved(1000, 250)).toBe(0.75);
    expect(spaceSaved(0, 0)).toBeNull();
    expect(formatSaved(spaceSaved(100, 120))).toBe('-20%');
    expect(formatSaved(0.6249)).toBe('62%');
    expect(formatSaved(null)).toBe(s.notApplicable);
  });
});

describe('tree', () => {
  it('builds folders first, in natural order, with totals', async () => {
    const result = await listing(fixture);
    const rows = buildTreeRows(result.entries);
    expect(rows.map((r) => `${'  '.repeat(r.depth)}${r.name}`)).toEqual([
      'docs',
      '  empty',
      '  guide',
      '    intro.md',
      '  readme.txt',
      'file2.txt',
      'file10.txt',
      'naïve 東京 🎉.txt',
    ]);
    const docs = rows[0]!;
    expect(docs.kind).toBe('folder');
    expect(docs.size).toBe(800 + 8);
    expect(docs.fileCount).toBe(2);
    expect(rows[1]!.entry?.isFolder).toBe(true);
    expect(rows[2]!.entry).toBeNull();
  });

  it('keeps duplicate paths and ignores empty or dot segments', () => {
    const entry = (path: string, index: number): ZipEntry => ({
      index,
      path,
      isFolder: false,
      size: 1,
      compressedSize: 1,
      method: 0,
      encrypted: false,
      crc32: 0,
      modified: null,
      localHeaderOffset: 0,
    });
    const rows = buildTreeRows([
      entry('a.txt', 0),
      entry('./a.txt', 1),
      entry('', 2),
      entry('/x//y', 3),
    ]);
    expect(rows.map((r) => r.path)).toEqual(['x', 'x/y', 'a.txt', 'a.txt']);
    const summary = summarise([entry('a.txt', 0), entry('a.txt', 1)], rows);
    expect(summary.duplicates).toBe(1);
    expect(summary.files).toBe(2);
  });

  it('does not let a folder called __proto__ escape the tree', () => {
    const rows = buildTreeRows([
      {
        index: 0,
        path: '__proto__/constructor/x',
        isFolder: false,
        size: 3,
        compressedSize: 3,
        method: 0,
        encrypted: false,
        crc32: 0,
        modified: null,
        localHeaderOffset: 0,
      },
    ]);
    expect(rows.map((r) => r.path)).toEqual([
      '__proto__',
      '__proto__/constructor',
      '__proto__/constructor/x',
    ]);
  });

  it('filters by path and keeps the folders leading to a match', async () => {
    const rows = buildTreeRows((await listing(fixture)).entries);
    expect(filterRows(rows, 'INTRO').map((r) => r.path)).toEqual([
      'docs',
      'docs/guide',
      'docs/guide/intro.md',
    ]);
    expect(filterRows(rows, '   ')).toHaveLength(rows.length);
    expect(filterRows(rows, '東京').map((r) => r.path)).toEqual(['naïve 東京 🎉.txt']);
    expect(filterRows(rows, 'nothing-here')).toEqual([]);
  });

  it('summarises files, folders and sizes', async () => {
    const result = await listing(fixture);
    const summary = summarise(result.entries, buildTreeRows(result.entries));
    expect(summary).toMatchObject({
      files: 5,
      folders: 3,
      size: 800 + 8 + 3 + 3 + 7,
      encrypted: 0,
    });
  });
});

describe('summaryReadout', () => {
  it('gives the figures and notes for comments, ZIP64, encryption, duplicates and stubs', async () => {
    const result = await listing(fixture);
    const plain = summaryReadout(
      result,
      summarise(result.entries, buildTreeRows(result.entries)),
      999,
    );
    expect(plain.summary?.text).toBe(s.summaryLine(5, 3));
    expect(plain.sections).toHaveLength(1);

    const odd = summaryReadout(
      { ...result, comment: 'Made by hand', zip64: true, prefixBytes: 2048 },
      { files: 2, folders: 0, size: 0, compressedSize: 0, encrypted: 1, duplicates: 1 },
      10,
    );
    expect(odd.sections.map((section) => section.kind)).toEqual([
      'stats',
      'rows',
      'note',
      'note',
      'note',
    ]);
    expect(JSON.stringify(odd)).toContain(s.encryptedNote(1));
    expect(JSON.stringify(odd)).toContain(s.prefixNote('2 KB'));
  });
});

describe('describePreview', () => {
  it('recognises images by their bytes', () => {
    expect(sniffImage(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))).toBe(
      'image/png',
    );
    expect(sniffImage(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))).toBe('image/jpeg');
    expect(sniffImage(enc.encode('GIF89a'))).toBe('image/gif');
    expect(sniffImage(enc.encode('RIFF....WEBPVP8 '))).toBe('image/webp');
    expect(sniffImage(enc.encode('RIFF....WAVEfmt '))).toBeNull();
    expect(describePreview(enc.encode('GIF87a....'))).toEqual({ kind: 'image', mime: 'image/gif' });
  });

  it('shows UTF-8 text, dropping a BOM, and never renders SVG', () => {
    expect(describePreview(new Uint8Array([0xef, 0xbb, 0xbf, ...enc.encode('héllo 🎉')]))).toEqual({
      kind: 'text',
      text: 'héllo 🎉',
      truncated: false,
      totalChars: 'héllo 🎉'.length,
    });
    const svg = describePreview(
      enc.encode('<svg xmlns="http://www.w3.org/2000/svg"><script/></svg>'),
    );
    expect(svg.kind).toBe('text');
  });

  it('truncates long text without splitting a surrogate pair', () => {
    const preview = describePreview(enc.encode('ab🎉cd'), { maxTextChars: 3, hexBytes: 16 });
    expect(preview).toEqual({ kind: 'text', text: 'ab', truncated: true, totalChars: 6 });
  });

  it('falls back to a hex dump for binary and non-UTF-8 data', () => {
    const preview = describePreview(new Uint8Array([0x00, 0x41, 0x42, 0xff]));
    expect(preview).toEqual({
      kind: 'binary',
      hex: `00000000  00 41 42 ff${' '.repeat(47 - 11)}  .AB.`,
      shownBytes: 4,
    });
    expect(describePreview(new Uint8Array([0xc3, 0x28])).kind).toBe('binary');
    expect(describePreview(new Uint8Array(2000)).kind === 'binary' && true).toBe(true);
    const big = describePreview(new Uint8Array(2000));
    expect(big.kind === 'binary' ? big.shownBytes : 0).toBe(512);
    expect(describePreview(new Uint8Array())).toEqual({ kind: 'empty' });
  });

  it('formats a hex dump across lines', () => {
    const dump = hexDump(new Uint8Array(20).map((_, i) => 0x30 + i));
    expect(dump.split('\n')).toHaveLength(2);
    expect(dump.split('\n')[1]!.startsWith('00000010  40 41 42 43')).toBe(true);
  });
});

describe('sample archive', () => {
  it('builds a readable archive', async () => {
    const bytes = await buildSampleArchive(
      new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    );
    const result = await listing(bytes);
    expect(result.entries.map((e) => e.path).sort()).toEqual([
      'field-notes/README.md',
      'field-notes/data/counts.csv',
      'field-notes/notes/to do.txt',
      'field-notes/photos/meadow.png',
    ]);
    const readme = result.entries.find((e) => e.path.endsWith('README.md'))!;
    const text = new TextDecoder().decode(
      await readEntry(bytesReader(bytes), bytes.length, readme),
    );
    expect(text).toBe(s.sampleReadme);
    expect((await listing(await buildSampleArchive(null))).entries).toHaveLength(3);
  });
});
