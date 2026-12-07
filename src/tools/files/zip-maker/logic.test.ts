import { unzipSync } from 'fflate';
import { describe, expect, it, vi } from 'vitest';
import { ToolError } from '@/lib/errors';
import {
  archiveFileName,
  createZip,
  createZipFromFiles,
  isAlreadyCompressed,
  sanitizeEntryName,
} from './logic';

const text = (value: string) => new TextEncoder().encode(value);
const decode = (bytes: Uint8Array | undefined) => new TextDecoder().decode(bytes);

describe('createZip', () => {
  it('creates an archive that unzips to the original files', async () => {
    const zip = await createZip([
      { name: 'hello.txt', data: text('Hello, world') },
      { name: 'data.json', data: text('{"a":1}') },
      { name: 'empty.bin', data: new Uint8Array(0) },
    ]);
    const files = unzipSync(zip);
    expect(Object.keys(files)).toEqual(['hello.txt', 'data.json', 'empty.bin']);
    expect(decode(files['hello.txt'])).toBe('Hello, world');
    expect(decode(files['data.json'])).toBe('{"a":1}');
    expect(files['empty.bin']).toHaveLength(0);
  });

  it('starts with the zip signature', async () => {
    const zip = await createZip([{ name: 'a.txt', data: text('a') }]);
    expect([...zip.slice(0, 4)]).toEqual([0x50, 0x4b, 0x03, 0x04]);
  });

  it('numbers duplicate names instead of overwriting', async () => {
    const zip = await createZip([
      { name: 'report.pdf', data: text('one') },
      { name: 'report.pdf', data: text('two') },
      { name: 'REPORT.pdf', data: text('three') },
    ]);
    const files = unzipSync(zip);
    expect(Object.keys(files)).toEqual(['report.pdf', 'report (2).pdf', 'REPORT (3).pdf']);
    expect(decode(files['report (2).pdf'])).toBe('two');
  });

  it('keeps a file named __proto__ instead of corrupting the archive', async () => {
    // As an object key that name replaces the prototype: the file used to come
    // out as "0", next to junk folders "1/" and "1/level/".
    const zip = await createZip([
      { name: '__proto__', data: text('secret') },
      { name: 'ok.txt', data: text('ok') },
      { name: '__proto__', data: text('again') },
      { name: 'constructor', data: text('fine as it is') },
    ]);
    const files = unzipSync(zip);
    expect(Object.keys(files)).toEqual([
      '__proto__ (renamed)',
      'ok.txt',
      '__proto__ (renamed) (2)',
      'constructor',
    ]);
    expect(decode(files['__proto__ (renamed)'])).toBe('secret');
    expect(decode(files['__proto__ (renamed) (2)'])).toBe('again');
    expect(decode(files['constructor'])).toBe('fine as it is');
  });

  it('compresses repetitive data and respects the store level', async () => {
    const data = text('abcdefgh'.repeat(20_000));
    const normal = await createZip([{ name: 'big.txt', data }], 'normal');
    const stored = await createZip([{ name: 'big.txt', data }], 'store');
    expect(normal.length).toBeLessThan(data.length / 20);
    expect(stored.length).toBeGreaterThan(data.length);
    expect(decode(unzipSync(stored)['big.txt'])).toHaveLength(data.length);
  });

  it('stores already-compressed formats whatever the level', async () => {
    const data = text('abcdefgh'.repeat(5000));
    const zip = await createZip([{ name: 'photo.jpg', data }], 'max');
    expect(zip.length).toBeGreaterThan(data.length);
  });

  it('preserves binary data and non-ASCII names exactly', async () => {
    const data = Uint8Array.from({ length: 5000 }, (_, index) => (index * 7919) % 256);
    const zip = await createZip([{ name: 'résumé – final.bin', data }]);
    const files = unzipSync(zip);
    expect(files['résumé – final.bin']).toEqual(data);
  });

  it('refuses an empty list and honours cancellation', async () => {
    await expect(createZip([])).rejects.toBeInstanceOf(ToolError);
    const controller = new AbortController();
    const pending = createZip(
      [{ name: 'a.txt', data: text('x'.repeat(2_000_000)) }],
      'max',
      controller.signal,
    );
    controller.abort();
    await expect(pending).rejects.toMatchObject({ name: 'AbortError' });
  });

  it('compresses entries larger than 160 KB without spawning inline Workers', async () => {
    const workerSpy = vi.fn(() => {
      throw new Error('inline Worker must not be spawned');
    });
    vi.stubGlobal('Worker', workerSpy);
    try {
      const payload = text('0123456789abcdef'.repeat(20_000)); // 320 KB > 160 KB fflate threshold
      const zip = await createZip([{ name: 'large.txt', data: payload }], 'normal');
      expect(workerSpy).not.toHaveBeenCalled();
      expect(decode(unzipSync(zip)['large.txt'])).toBe(decode(payload));
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe('createZipFromFiles', () => {
  it('streams File inputs into a zip Blob with progress and handles cancellation', async () => {
    const files = [
      new File(['hello streaming world'], 'hello.txt', { type: 'text/plain' }),
      new File(['duplicate'], 'hello.txt', { type: 'text/plain' }),
      new File([''], 'empty.txt', { type: 'text/plain' }),
    ];
    const progressEvents: number[] = [];
    const blob = await createZipFromFiles(files, 'normal', {
      onProgress: (fraction) => progressEvents.push(fraction),
    });
    expect(progressEvents.length).toBeGreaterThanOrEqual(files.length);
    const extracted = unzipSync(new Uint8Array(await blob.arrayBuffer()));
    expect(Object.keys(extracted)).toEqual(['hello.txt', 'hello (2).txt', 'empty.txt']);
    expect(decode(extracted['hello.txt'])).toBe('hello streaming world');
    expect(decode(extracted['hello (2).txt'])).toBe('duplicate');
    expect(extracted['empty.txt']).toHaveLength(0);

    const controller = new AbortController();
    controller.abort();
    await expect(
      createZipFromFiles(files, 'normal', { signal: controller.signal }),
    ).rejects.toMatchObject({ name: 'AbortError' });
  });
});

describe('archiveFileName', () => {
  it('adds .zip once and falls back to a default', () => {
    expect(archiveFileName('photos')).toBe('photos.zip');
    expect(archiveFileName('photos.zip')).toBe('photos.zip');
    expect(archiveFileName('Photos.ZIP')).toBe('Photos.zip');
    expect(archiveFileName('   ')).toBe('archive.zip');
  });

  it('removes characters that are not allowed in file names', () => {
    expect(archiveFileName('q3/report: "final"?')).toBe('q3-report- -final--.zip');
    expect(archiveFileName('..hidden')).toBe('hidden.zip');
    expect(archiveFileName('trailing. ')).toBe('trailing.zip');
    expect(archiveFileName('x'.repeat(300))).toHaveLength(124);
  });
});

describe('isAlreadyCompressed', () => {
  it('recognises compressed formats by extension, ignoring case', () => {
    expect(isAlreadyCompressed('movie.MP4')).toBe(true);
    expect(isAlreadyCompressed('scan.pdf')).toBe(true);
    expect(isAlreadyCompressed('notes.txt')).toBe(false);
    expect(isAlreadyCompressed('mp4')).toBe(false);
  });
});

describe('sanitizeEntryName', () => {
  it('strips traversal segments, absolute roots, Windows drive prefixes, and control characters', () => {
    expect(sanitizeEntryName('../../etc/passwd')).toBe('etc/passwd');
    expect(sanitizeEntryName('/abs/path/file.txt')).toBe('abs/path/file.txt');
    expect(sanitizeEntryName('C:\\Windows\\System32\\cmd.exe')).toBe('Windows/System32/cmd.exe');
    expect(sanitizeEntryName('../C:/../secret.txt')).toBe('secret.txt');
    expect(sanitizeEntryName('C:relative.txt')).toBe('relative.txt');
    expect(sanitizeEntryName('a/./b/../c.txt')).toBe('a/b/c.txt');
    expect(sanitizeEntryName('bad\x00name\nline.txt')).toBe('badnameline.txt');
    expect(sanitizeEntryName('dir/__proto__/x.txt')).toBe('dir/__proto__ (renamed)/x.txt');
    expect(sanitizeEntryName('../../')).toBe('file');
    expect(sanitizeEntryName('C:\\..')).toBe('file');
  });

  it('prevents Zip Slip entries when creating archives and still deduplicates', async () => {
    const zip = await createZip([
      { name: '../evil.txt', data: text('one') },
      { name: '/evil.txt', data: text('two') },
      { name: 'C:\\sub\\..\\evil.txt', data: text('three') },
    ]);
    const files = unzipSync(zip);
    expect(Object.keys(files)).toEqual(['evil.txt', 'evil (2).txt', 'sub/evil.txt']);
    expect(decode(files['evil.txt'])).toBe('one');
    expect(decode(files['evil (2).txt'])).toBe('two');
    expect(decode(files['sub/evil.txt'])).toBe('three');
  });
});
