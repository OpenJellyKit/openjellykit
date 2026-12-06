import { zipSync } from 'fflate';
import type * as Fflate from 'fflate';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ToolError } from '@/lib/errors';
import { decodeEntryName, extractZip, isClutter, safeEntryPath } from './logic';

/** Calls made to the parts of fflate that start workers of their own. */
const workerCalls = vi.hoisted(() => [] as string[]);

vi.mock('fflate', async (importOriginal) => {
  const actual = await importOriginal<typeof Fflate>();
  const recorded =
    <Args extends unknown[], Result>(name: string, call: (...args: Args) => Result) =>
    (...args: Args): Result => {
      workerCalls.push(name);
      return call(...args);
    };
  return {
    ...actual,
    unzip: recorded('unzip', actual.unzip),
    inflate: recorded('inflate', actual.inflate),
  };
});

beforeEach(() => {
  workerCalls.length = 0;
});

const text = (value: string) => new TextEncoder().encode(value);
const decode = (bytes: Uint8Array | undefined) => new TextDecoder().decode(bytes);
const fromBase64 = (value: string) => Uint8Array.from(atob(value), (char) => char.charCodeAt(0));
const contents = (files: { path: string; data: Uint8Array }[]) =>
  files.map((file) => [file.path, decode(file.data)]);

/** Where a byte sequence first appears, searching from `from`. */
function indexOfBytes(haystack: Uint8Array, needle: ArrayLike<number>, from = 0): number {
  for (let index = from; index <= haystack.length - needle.length; index += 1) {
    let match = true;
    for (let offset = 0; match && offset < needle.length; offset += 1) {
      match = haystack[index + offset] === needle[offset];
    }
    if (match) return index;
  }
  return -1;
}

/** A copy with every occurrence of `from` overwritten by `to`, which is the same length. */
function replaceBytes(archive: Uint8Array, from: Uint8Array, to: ArrayLike<number>): Uint8Array {
  const copy = archive.slice();
  for (
    let at = indexOfBytes(copy, from);
    at >= 0;
    at = indexOfBytes(copy, from, at + from.length)
  ) {
    copy.set(to, at);
  }
  return copy;
}

/** A copy with a little-endian number written into the first central directory header. */
function patchDirectory(archive: Uint8Array, field: number, size: 2 | 4, value: number) {
  const copy = archive.slice();
  const header = indexOfBytes(copy, [0x50, 0x4b, 0x01, 0x02]);
  const view = new DataView(copy.buffer);
  if (size === 2) view.setUint16(header + field, value, true);
  else view.setUint32(header + field, value, true);
  return copy;
}

/**
 * A 98-byte archive that claims to hold `entries` files: a zip64 end record,
 * its locator and an ordinary end record, with no directory behind them.
 */
function archiveClaiming(entries: number): Uint8Array {
  const bytes = new Uint8Array(98);
  const view = new DataView(bytes.buffer);
  view.setUint32(0, 0x06064b50, true);
  view.setUint32(4, 44, true);
  view.setUint32(24, entries, true);
  view.setUint32(32, entries, true);
  view.setUint32(48, bytes.length, true);
  view.setUint32(56, 0x07064b50, true);
  view.setUint32(72, 1, true);
  view.setUint32(76, 0x06054b50, true);
  view.setUint16(84, 0xffff, true);
  view.setUint16(86, 0xffff, true);
  view.setUint32(88, 0xffffffff, true);
  view.setUint32(92, 0xffffffff, true);
  return bytes;
}

// Real archives, base64 encoded. Each comment is the command that made it.

// mkdir src; printf 'Curriculum vitae\n' > src/résumé.txt
// ditto -c -k --sequesterRsrc --keepParent src finder.zip   (what Finder's Compress runs)
const FINDER_ZIP =
  'UEsDBAoAAAAAAAuihF0AAAAAAAAAAAAAAAAEABAAc3JjL1VYDACWHxNrlh8Ta/UBAABQSwMEFAAIAAgAC6KEXQAAAAAAAAAAAAAAABAAEABzcmMvcsOpc3Vtw6kudHh0VVgMAJYfE2uWHxNr9QEAAHMuLSrKTC7NKc1VKMssSUzlAgBQSwcIutj6dxMAAAARAAAAUEsDBAoAAAAAAAuihF0AAAAAAAAAAAAAAAAJABAAX19NQUNPU1gvVVgMAJYfE2uWHxNr9QEUAFBLAwQKAAAAAAALooRdAAAAAAAAAAAAAAAADQAQAF9fTUFDT1NYL3NyYy9VWAwAlh8Ta5YfE2v1ARQAUEsDBBQACAAIAAuihF0AAAAAAAAAAAAAAAAbABAAX19NQUNPU1gvc3JjLy5fcsOpc3Vtw6kudHh0VVgMAJYfE2uWHxNr9QEAAGNgFWNnYGJg8E1MVvAPVohQgAKQGAMnEBsBcSEQg/iLGYgCjiEhQVAmSMcMIOZGU8KIEBdNzs/VSywoyEnVKyjKL0vNS8xLTmVgZGJov9PYnMUY+BYAUEsHCByTGJhWAAAAowAAAFBLAQIVAwoAAAAAAAuihF0AAAAAAAAAAAAAAAAEAAwAAAAAAAAAAEDtQQAAAABzcmMvVVgIAJYfE2uWHxNrUEsBAhUDFAAIAAgAC6KEXbrY+ncTAAAAEQAAABAADAAAAAAAAAAAQKSBMgAAAHNyYy9yw6lzdW3DqS50eHRVWAgAlh8Ta5YfE2tQSwECFQMKAAAAAAALooRdAAAAAAAAAAAAAAAACQAMAAAAAAAAAABA/UGTAAAAX19NQUNPU1gvVVgIAJYfE2uWHxNrUEsBAhUDCgAAAAAAC6KEXQAAAAAAAAAAAAAAAA0ADAAAAAAAAAAAQP1BygAAAF9fTUFDT1NYL3NyYy9VWAgAlh8Ta5YfE2tQSwECFQMUAAgACAALooRdHJMYmFYAAACjAAAAGwAMAAAAAAAAAABApIEFAQAAX19NQUNPU1gvc3JjLy5fcsOpc3Vtw6kudHh0VVgIAJYfE2uWHxNrUEsFBgAAAAAFAAUAZwEAALQBAAAAAA==';

// zip -r infozip.zip src   (Info-ZIP 3.0, same folder)
const INFOZIP_ZIP =
  'UEsDBAoAAAAAAAuihF0AAAAAAAAAAAAAAAAEABwAc3JjL1VUCQADlh8Ta5YfE2t1eAsAAQT1AQAABAAAAABQSwMECgAAAAAAC6KEXbrY+ncRAAAAEQAAABAAHABzcmMvcsOpc3Vtw6kudHh0VVQJAAOWHxNrlh8Ta3V4CwABBPUBAAAEAAAAAEN1cnJpY3VsdW0gdml0YWUKUEsBAh4DCgAAAAAAC6KEXQAAAAAAAAAAAAAAAAQAGAAAAAAAAAAQAO1BAAAAAHNyYy9VVAUAA5YfE2t1eAsAAQT1AQAABAAAAABQSwECHgMKAAAAAAALooRdutj6dxEAAAARAAAAEAAYAAAAAAABAAAApIE+AAAAc3JjL3LDqXN1bcOpLnR4dFVUBQADlh8Ta3V4CwABBPUBAAAEAAAAAFBLBQYAAAAAAgACAKAAAACZAAAAAAA=';

// printf 'JPEG-ish bytes 0123456789' > photo.jpg; zip -P secret -0 stored.zip photo.jpg
const ENCRYPTED_STORED_ZIP =
  'UEsDBAoACQAAAAuihF3obNzVJQAAABkAAAAJABwAcGhvdG8uanBnVVQJAAOWHxNrlh8Ta3V4CwABBPUBAAAEAAAAAP5FykJxHmq23y5tdGwD3wGjkUh8bHOhK8b6jWUFVK/BbOpAU9dQSwcI6Gzc1SUAAAAZAAAAUEsBAh4DCgAJAAAAC6KEXehs3NUlAAAAGQAAAAkAGAAAAAAAAAAAAKSBAAAAAHBob3RvLmpwZ1VUBQADlh8Ta3V4CwABBPUBAAAEAAAAAFBLBQYAAAAAAQABAE8AAAB4AAAAAAA=';

// zip -P secret deflated.zip notes.txt   (48 bytes of repeated text)
const ENCRYPTED_DEFLATED_ZIP =
  'UEsDBBQACQAIAAuihF34uF6vGAAAADAAAAAJABwAbm90ZXMudHh0VVQJAAOWHxNrlh8Ta3V4CwABBPUBAAAEAAAAAIHlx0ruQYxQF1cBFJhCcDgsNAN44trUGlBLBwj4uF6vGAAAADAAAABQSwECHgMUAAkACAALooRd+LherxgAAAAwAAAACQAYAAAAAAABAAAApIEAAAAAbm90ZXMudHh0VVQFAAOWHxNrdXgLAAEE9QEAAAQAAAAAUEsFBgAAAAABAAEATwAAAGsAAAAAAA==';

// printf 'streamed through a pipe\n' | zip -fz streamed.zip -   (-fz forces zip64)
const ZIP64_STREAMED_ZIP =
  'UEsDBC0AAAAAAAuihF2uJJJb//////////8BABQALQEAEAAYAAAAAAAAABgAAAAAAAAAc3RyZWFtZWQgdGhyb3VnaCBhIHBpcGUKUEsBAh4DLQAAAAAAC6KEXa4kklsYAAAA/////wEADAAAAAAAAQAAALARAAAAAC0BAAgAGAAAAAAAAABQSwYGLAAAAAAAAAAeAy0AAAAAAAAAAAABAAAAAAAAAAEAAAAAAAAAOwAAAAAAAABLAAAAAAAAAFBLBgcAAAAAhgAAAAAAAAABAAAAUEsFBgAAAAABAAEAOwAAAP////8AAA==';

// Python's zipfile with ZIP64_LIMIT and ZIP_FILECOUNT_LIMIT set to 0, so both
// deflated entries carry 64-bit sizes and the second a 64-bit header offset.
const ZIP64_PYTHON_ZIP =
  'UEsDBC0AAAAIAIMYIlzXS0Wh//////////8JABQAZmlyc3QudHh0AQAQAB4AAAAAAAAADAAAAAAAAABLyywqLlFIw05yAQBQSwMELQAAAAgAgxgiXKtGodr//////////woAFABzZWNvbmQudHh0AQAQABwAAAAAAAAADQAAAAAAAAArTk3Oz0tRKMZCcQEAUEsBAi0DLQAAAAgAgxgiXNdLRaH//////////wkAFAAAAAAAAAAAAIABAAAAAGZpcnN0LnR4dAEAEAAeAAAAAAAAAAwAAAAAAAAAUEsBAi0DLQAAAAgAgxgiXKtGodr//////////woAHAAAAAAAAAAAAIAB/////3NlY29uZC50eHQBABgAHAAAAAAAAAANAAAAAAAAAEcAAAAAAAAAUEsGBiwAAAAAAAAALQAtAAAAAAAAAAAAAgAAAAAAAAACAAAAAAAAAJ8AAAAAAAAAkAAAAAAAAABQSwYHAAAAAC8BAAAAAAAAAQAAAFBLBQYAAAAAAgACAJ8AAACQAAAAAAA=';

describe('extractZip', () => {
  it('extracts files with their paths and contents', async () => {
    const archive = zipSync({
      'readme.txt': text('hello'),
      docs: { 'guide.md': text('# Guide'), nested: { 'deep.txt': text('deep') } },
    });
    const files = await extractZip(archive);
    expect(files.map((file) => file.path)).toEqual([
      'docs/guide.md',
      'docs/nested/deep.txt',
      'readme.txt',
    ]);
    expect(decode(files.find((file) => file.path === 'docs/nested/deep.txt')?.data)).toBe('deep');
  });

  it('round-trips binary data, compressed or stored', async () => {
    const data = Uint8Array.from({ length: 20_000 }, (_, index) => (index * 31) % 256);
    for (const level of [0, 9] as const) {
      const [file] = await extractZip(zipSync({ 'blob.bin': [data, { level }] }));
      expect(file?.data).toEqual(data);
    }
  });

  it('skips folders and operating-system clutter', async () => {
    const archive = zipSync({
      'photo.jpg': text('img'),
      '__MACOSX/._photo.jpg': text('junk'),
      '.DS_Store': text('junk'),
      'sub/Thumbs.db': text('junk'),
      'sub/._hidden': text('junk'),
      'empty-folder/': new Uint8Array(0),
    });
    expect((await extractZip(archive)).map((file) => file.path)).toEqual(['photo.jpg']);
  });

  it('neutralises paths that try to escape the folder', async () => {
    const archive = zipSync({ '../../etc/passwd': text('x'), '/absolute/file.txt': text('y') });
    expect((await extractZip(archive)).map((file) => file.path)).toEqual([
      'absolute/file.txt',
      'etc/passwd',
    ]);
  });

  it('rejects files that are not zip archives', async () => {
    await expect(extractZip(text('just some text, definitely not a zip archive'))).rejects.toThrow(
      /not a zip archive/,
    );
    await expect(extractZip(new Uint8Array(4))).rejects.toBeInstanceOf(ToolError);
  });

  it('rejects damaged archives', async () => {
    const archive = zipSync({ 'a.txt': text('hello world'.repeat(100)) });
    await expect(extractZip(archive.slice(0, archive.length - 30))).rejects.toThrow(
      /could not be opened/,
    );
  });

  it('reports an archive with nothing extractable', async () => {
    await expect(extractZip(zipSync({ 'folder/': new Uint8Array(0) }))).rejects.toThrow(/empty/);
  });

  it('enforces the file count and size limits', async () => {
    const many = zipSync({ 'a.txt': text('a'), 'b.txt': text('b'), 'c.txt': text('c') });
    await expect(extractZip(many, { maxFiles: 2, maxBytes: 1e9 })).rejects.toThrow(/too large/);
    const big = zipSync({ 'big.txt': text('x'.repeat(10_000)) });
    await expect(extractZip(big, { maxFiles: 10, maxBytes: 5000 })).rejects.toThrow(/too large/);
  });

  it('counts files, not folders or clutter, towards the file limit', async () => {
    // One real file among five entries.
    const files = await extractZip(fromBase64(FINDER_ZIP), { maxFiles: 1, maxBytes: 1e9 });
    expect(files).toHaveLength(1);
  });

  it('bounds how many entries it will list, folders and clutter included', async () => {
    const folders = zipSync({
      'a/': new Uint8Array(0),
      'b/': new Uint8Array(0),
      'c/': new Uint8Array(0),
      '.DS_Store': text('junk'),
    });
    await expect(
      extractZip(folders, { maxFiles: 10, maxBytes: 1e9, maxEntries: 3 }),
    ).rejects.toMatchObject({
      message: 'This archive is too large to unpack here.',
      detail: 'Extraction stopped because it lists more than 3 entries.',
    });
    await expect(
      extractZip(folders, { maxFiles: 10, maxBytes: 1e9, maxEntries: 4 }),
    ).rejects.toThrow(/empty/);
  });

  it('rejects an entry count the file cannot hold, without walking it', async () => {
    // 4,294,967,295 claimed entries used to mean minutes of frozen main thread.
    for (const claimed of [20_000, 0xffffffff]) {
      const started = performance.now();
      await expect(extractZip(archiveClaiming(claimed))).rejects.toMatchObject({
        message: 'This archive could not be opened.',
        detail: 'It appears to be damaged or incomplete.',
      });
      expect(performance.now() - started).toBeLessThan(1000);
    }
    // A plausible count still fails, because there is no directory to read.
    await expect(extractZip(archiveClaiming(2))).rejects.toThrow(/could not be opened/);
  });

  it('reads names stored as UTF-8 without the UTF-8 flag', async () => {
    // Neither macOS nor Info-ZIP sets the flag, so the name must not come out as "rÃ©sumÃ©".
    for (const archive of [FINDER_ZIP, INFOZIP_ZIP]) {
      expect(contents(await extractZip(fromBase64(archive)))).toEqual([
        ['src/résumé.txt', 'Curriculum vitae\n'],
      ]);
    }
  });

  it('reads flagged UTF-8 names, including emoji and non-Latin scripts', async () => {
    const archive = zipSync({ 'données/été 🎉.txt': text('a'), '文档/报告.txt': text('b') });
    expect(contents(await extractZip(archive))).toEqual([
      ['données/été 🎉.txt', 'a'],
      ['文档/报告.txt', 'b'],
    ]);
  });

  it('falls back to code page 437 for names that are not UTF-8', async () => {
    // "résumé.txt" as an old DOS or Windows tool writes it: é is the single byte 0x82.
    const archive = replaceBytes(
      zipSync({ 'r?sum?.txt': text('cv') }),
      text('r?sum?.txt'),
      [0x72, 0x82, 0x73, 0x75, 0x6d, 0x82, 0x2e, 0x74, 0x78, 0x74],
    );
    expect(contents(await extractZip(archive))).toEqual([['résumé.txt', 'cv']]);
  });

  it('keeps every entry when names repeat', async () => {
    const archive = replaceBytes(
      zipSync({ 'a.txt': text('one'), 'b.txt': text('two'), 'c.txt': text('three') }),
      text('b.txt'),
      text('a.txt'),
    );
    expect(contents(await extractZip(archive))).toEqual([
      ['a (2).txt', 'two'],
      ['a.txt', 'one'],
      ['c.txt', 'three'],
    ]);
  });

  it('numbers names that only collide once their paths are cleaned', async () => {
    const archive = zipSync({
      'docs.v2/notes': text('first'),
      '../docs.v2/notes': text('second'),
      '/docs.v2/notes': text('third'),
      'docs.v2/notes (2)': text('already numbered'),
    });
    expect(contents(await extractZip(archive))).toEqual([
      ['docs.v2/notes', 'first'],
      ['docs.v2/notes (2)', 'second'],
      ['docs.v2/notes (2) (2)', 'already numbered'],
      ['docs.v2/notes (3)', 'third'],
    ]);
  });

  it('says when an archive is password protected', async () => {
    // The stored entry used to come back as ciphertext, the deflated one as "damaged".
    for (const archive of [ENCRYPTED_STORED_ZIP, ENCRYPTED_DEFLATED_ZIP]) {
      await expect(extractZip(fromBase64(archive))).rejects.toMatchObject({
        name: 'ToolError',
        message: 'This archive is password protected.',
        detail: 'Encrypted archives cannot be opened here.',
      });
    }
  });

  it('reads zip64 archives', async () => {
    expect(contents(await extractZip(fromBase64(ZIP64_STREAMED_ZIP)))).toEqual([
      ['-', 'streamed through a pipe\n'],
    ]);
    expect(contents(await extractZip(fromBase64(ZIP64_PYTHON_ZIP)))).toEqual([
      ['first.txt', 'first first first first first\n'],
      ['second.txt', 'second second second second\n'],
    ]);
  });

  it('rejects compression methods it cannot unpack', async () => {
    // 12 is bzip2.
    const archive = patchDirectory(zipSync({ 'a.txt': text('hello') }), 10, 2, 12);
    await expect(extractZip(archive)).rejects.toMatchObject({
      message: 'This archive could not be opened.',
      detail: 'It uses a compression method that is not supported.',
    });
  });

  it('rejects entries whose data does not match the directory', async () => {
    const body = text('hello world, '.repeat(50));
    const damaged = { message: 'This archive could not be opened.' };

    // The directory claims fewer bytes than the data inflates to, then more.
    const deflated = zipSync({ 'a.txt': body });
    for (const claimed of [body.length - 1, 10, body.length + 1]) {
      await expect(extractZip(patchDirectory(deflated, 24, 4, claimed))).rejects.toMatchObject(
        damaged,
      );
    }

    const stored = zipSync({ 'a.txt': body }, { level: 0 });
    await expect(extractZip(patchDirectory(stored, 24, 4, 3))).rejects.toMatchObject(damaged);
    // The entry's data would run past the end of the file.
    await expect(extractZip(patchDirectory(stored, 20, 4, 5000))).rejects.toMatchObject(damaged);
    // The directory points at something that is not an entry.
    await expect(extractZip(patchDirectory(stored, 42, 4, 7))).rejects.toMatchObject(damaged);
  });

  it('treats an archive with no entries as empty', async () => {
    await expect(extractZip(zipSync({}))).rejects.toThrow(/empty/);
  });

  it('says so when an entry is too big to allocate', async () => {
    // Raise the 64-bit original size of the first entry to 2^53 bytes, more than
    // any buffer can hold, and lift the limit that would normally catch it.
    const archive = fromBase64(ZIP64_PYTHON_ZIP);
    const sizeField = indexOfBytes(archive, [0x50, 0x4b, 0x01, 0x02]) + 46 + 'first.txt'.length + 4;
    new DataView(archive.buffer).setUint32(sizeField + 4, 2 ** 21, true);
    await expect(
      extractZip(archive, { maxFiles: 10, maxBytes: Number.POSITIVE_INFINITY }),
    ).rejects.toMatchObject({
      message: 'This archive is too large to unpack here.',
      detail: 'Extraction stopped because there is not enough free memory to hold its contents.',
    });
  });

  it('unpacks large entries itself, never through the workers fflate would start', async () => {
    // Above 512 KB each, the size from which fflate's own unzip gives every entry
    // a worker, all at once, and each worker a copy of the whole archive.
    const words = ['alpha ', 'beta ', 'gamma '];
    const large = (seed: number) =>
      text(Array.from({ length: 150_000 }, (_, index) => words[(index * seed) % 3]).join(''));
    const archive = zipSync({ 'one.txt': large(1), 'two.txt': large(2), 'small.txt': text('s') });
    const original = archive.slice();

    const files = await extractZip(archive);
    expect(files.map((file) => file.path)).toEqual(['one.txt', 'small.txt', 'two.txt']);
    expect(files[0]?.data).toEqual(large(1));
    expect(files[2]?.data).toEqual(large(2));
    expect(workerCalls).toEqual([]);
    // The caller's archive is neither handed over nor altered.
    expect(archive).toEqual(original);
  });

  it('returns each file in a buffer of its own, not a view of the archive', async () => {
    const archive = zipSync({
      'stored.bin': [text('stored'), { level: 0 }],
      'packed.txt': text('p'),
    });
    const files = await extractZip(archive);
    expect(files.map((file) => file.data.buffer === archive.buffer)).toEqual([false, false]);
    expect(new Set(files.map((file) => file.data.buffer)).size).toBe(2);
  });

  it('extracts empty files, stored or deflated', async () => {
    const archive = zipSync({
      'stored-empty.txt': [new Uint8Array(0), { level: 0 }],
      'deflated-empty.txt': [new Uint8Array(0), { level: 9 }],
    });
    expect(contents(await extractZip(archive))).toEqual([
      ['deflated-empty.txt', ''],
      ['stored-empty.txt', ''],
    ]);
    // Some writers mark an empty file as deflated and give it no data at all.
    const noData = patchDirectory(
      zipSync({ 'e.txt': [new Uint8Array(0), { level: 9 }] }),
      20,
      4,
      0,
    );
    expect(contents(await extractZip(noData))).toEqual([['e.txt', '']]);
  });
});

describe('path helpers', () => {
  it('normalises entry paths', () => {
    expect(safeEntryPath('a\\b\\c.txt')).toBe('a/b/c.txt');
    expect(safeEntryPath('C:\\Users\\me\\file.txt')).toBe('Users/me/file.txt');
    expect(safeEntryPath('./a/./b/../c')).toBe('a/b/c');
    expect(safeEntryPath('///')).toBe('');
  });

  it('decodes entry names as UTF-8 first and code page 437 otherwise', () => {
    const bytes = (...values: number[]) => Uint8Array.from(values);
    expect(decodeEntryName(text('plain.txt'), false)).toBe('plain.txt');
    expect(decodeEntryName(text('naïve 文.txt'), false)).toBe('naïve 文.txt');
    expect(decodeEntryName(text('naïve 文.txt'), true)).toBe('naïve 文.txt');
    // Known code page 437 values: 0x80 Ç, 0x81 ü, 0x9C £, 0xE1 ß, 0xF6 ÷, 0xFE ■.
    expect(decodeEntryName(bytes(0x80, 0x81, 0x9c, 0xe1, 0xf6, 0xfe), false)).toBe('Çü£ß÷■');
    expect(decodeEntryName(bytes(0x41, 0xb0, 0xdb, 0xff), false)).toBe('A░█\u00a0');
    // Flagged as UTF-8 but invalid: the bad byte is replaced, never reinterpreted.
    expect(decodeEntryName(bytes(0x61, 0x82, 0x62), true)).toBe('a\ufffdb');
    expect(decodeEntryName(new Uint8Array(0), false)).toBe('');
  });

  it('identifies clutter without flagging real files', () => {
    expect(isClutter('__MACOSX/foo')).toBe(true);
    expect(isClutter('a/b/.DS_Store')).toBe(true);
    expect(isClutter('a/._resource')).toBe(true);
    expect(isClutter('notes/DS_Store.txt')).toBe(false);
    expect(isClutter('a/_file')).toBe(false);
  });
});
