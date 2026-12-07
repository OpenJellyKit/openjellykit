import zlib from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { Adler32, Crc32 } from './checksums';
import {
  compress,
  compressedName,
  DECOMPRESS_SLICE,
  decompress,
  decompressedName,
  gzipStoredName,
  isGzip,
  isZlib,
  planFor,
} from './logic';
import type { Options } from './options';
import { s } from './strings';

const utf8 = (text: string) => new TextEncoder().encode(text);
const join = (chunks: Uint8Array[]) => new Uint8Array(Buffer.concat(chunks));
const options = (patch: Partial<Options> = {}): Options => ({
  direction: 'auto',
  format: 'gzip',
  level: '6',
  keepName: true,
  ...patch,
});
const text = 'Zoë 🦊 日本語 — the quick brown fox. '.repeat(2000);
const input = (bytes: Uint8Array, name = 'notes.txt') => ({ bytes, name, lastModified: 0 });

describe('checksums', () => {
  it('match node:zlib', () => {
    for (const sample of ['', 'a', text, 'x'.repeat(70_000)]) {
      const crc = new Crc32();
      crc.update(utf8(sample));
      expect(crc.value).toBe(zlib.crc32(sample));
    }
    // Adler-32 of "Wikipedia" is the published example value.
    const adler = new Adler32();
    adler.update(utf8('Wikipedia'));
    expect(adler.value).toBe(0x11e60398);
  });

  it('give the same answer whether fed at once or in pieces', () => {
    const bytes = utf8(text);
    const whole = new Adler32();
    whole.update(bytes);
    const parts = new Adler32();
    parts.update(bytes.subarray(0, 7));
    parts.update(bytes.subarray(7));
    expect(parts.value).toBe(whole.value);
  });
});

describe('compress', () => {
  it('writes gzip that node:zlib reads back, at every level', async () => {
    for (const level of ['1', '6', '9'] as const) {
      const out = join(await compress(input(utf8(text)), 'gzip', { level, keepName: true }));
      expect(isGzip(out)).toBe(true);
      expect(zlib.gunzipSync(out).toString()).toBe(text);
    }
  });

  it('writes zlib and raw deflate that node:zlib reads back', async () => {
    const z = join(await compress(input(utf8(text)), 'zlib', { level: '6', keepName: true }));
    expect(isZlib(z)).toBe(true);
    expect(zlib.inflateSync(z).toString()).toBe(text);
    const raw = join(await compress(input(utf8(text)), 'deflate', { level: '9', keepName: true }));
    expect(zlib.inflateRawSync(raw).toString()).toBe(text);
  });

  it('stores the name only when asked, and only a Latin-1 one', async () => {
    const named = join(
      await compress(input(utf8('x'), 'café.txt'), 'gzip', { level: '6', keepName: true }),
    );
    expect(gzipStoredName(named)).toBe('café.txt');
    const anonymous = join(
      await compress(input(utf8('x'), 'café.txt'), 'gzip', { level: '6', keepName: false }),
    );
    expect(gzipStoredName(anonymous)).toBeNull();
    expect([...anonymous.subarray(4, 8)]).toEqual([0, 0, 0, 0]);
    const greek = join(
      await compress(input(utf8('x'), 'αβγ.txt'), 'gzip', { level: '6', keepName: true }),
    );
    expect(gzipStoredName(greek)).toBeNull();
  });

  it('compresses an empty file', async () => {
    const out = join(await compress(input(new Uint8Array(0)), 'gzip', options()));
    expect(zlib.gunzipSync(out).length).toBe(0);
  });

  it('stops when cancelled', async () => {
    const controller = new AbortController();
    controller.abort();
    await expect(
      compress(input(new Uint8Array(3_000_000)), 'gzip', options(), { signal: controller.signal }),
    ).rejects.toThrow();
  });
});

describe('decompress', () => {
  it('reads gzip written by node:zlib, with progress', async () => {
    const big = Buffer.from(text.repeat(30));
    const gz = new Uint8Array(zlib.gzipSync(big));
    const seen: number[] = [];
    const out = await decompress(gz, 'gzip', 'a.gz', { progress: (f) => seen.push(f) });
    expect(Buffer.from(join(out.chunks)).equals(big)).toBe(true);
    expect(out.members).toBe(1);
    expect(seen.at(-1)).toBe(1);
  });

  it('reads every member of a multi-member gzip file', async () => {
    const both = new Uint8Array(
      Buffer.concat([zlib.gzipSync('hello '), zlib.gzipSync(''), zlib.gzipSync('world')]),
    );
    const out = await decompress(both, 'gzip', 'm.gz');
    expect(Buffer.from(join(out.chunks)).toString()).toBe('hello world');
    expect(out.members).toBe(3);
  });

  it('reads zlib and raw deflate', async () => {
    const z = new Uint8Array(zlib.deflateSync(text));
    expect(Buffer.from(join((await decompress(z, 'zlib', 'a.zz')).chunks)).toString()).toBe(text);
    const raw = new Uint8Array(zlib.deflateRawSync(text));
    expect(Buffer.from(join((await decompress(raw, 'deflate', 'a')).chunks)).toString()).toBe(text);
  });

  it('round-trips with compress', async () => {
    const bytes = new Uint8Array(2_500_000);
    for (let i = 0; i < bytes.length; i++) bytes[i] = (i * 7919) % 251;
    for (const format of ['gzip', 'zlib', 'deflate'] as const) {
      const packed = join(await compress(input(bytes), format, options()));
      const out = await decompress(packed, format, 'x');
      expect(join(out.chunks)).toEqual(bytes);
    }
  });

  it('reports a damaged CRC, a wrong size and a truncated file', async () => {
    const gz = new Uint8Array(zlib.gzipSync(text));
    const badCrc = gz.slice();
    badCrc[gz.length - 6]! ^= 1;
    await expect(decompress(badCrc, 'gzip', 'a.gz')).rejects.toThrow(s.checksumFailed('a.gz'));
    const badSize = gz.slice();
    badSize[gz.length - 1]! ^= 1;
    await expect(decompress(badSize, 'gzip', 'a.gz')).rejects.toThrow(s.checksumFailed('a.gz'));
    await expect(decompress(gz.subarray(0, gz.length - 4), 'gzip', 'a.gz')).rejects.toThrow();
    await expect(decompress(gz.subarray(0, 40), 'gzip', 'a.gz')).rejects.toThrow(
      s.incomplete('a.gz'),
    );
  });

  it('reports a damaged zlib checksum', async () => {
    const z = new Uint8Array(zlib.deflateSync(text));
    z[z.length - 1]! ^= 1;
    await expect(decompress(z, 'zlib', 'a.zz')).rejects.toThrow(s.checksumFailed('a.zz'));
  });

  it('reports data that is not compressed', async () => {
    const plain = utf8('just some text, not deflate at all \u0000\u00ff');
    await expect(decompress(plain, 'deflate', 'x.bin')).rejects.toThrow(ToolErrorLike);
    await expect(decompress(new Uint8Array(0), 'deflate', 'e')).rejects.toThrow(s.incomplete('e'));
  });

  it('stops a file that expands past the limit', async () => {
    const bomb = new Uint8Array(zlib.gzipSync(Buffer.alloc(5_000_000)));
    await expect(decompress(bomb, 'gzip', 'bomb.gz', {}, 1_000_000)).rejects.toThrow(
      s.tooLarge('bomb.gz'),
    );
  });

  it('feeds decompression in small DECOMPRESS_SLICE chunks and aborts a multi-slice bomb early', async () => {
    // Build a multi-member gzip larger than 2 * DECOMPRESS_SLICE compressed where each member expands to 3 MB.
    const member = zlib.gzipSync(Buffer.alloc(3_000_000));
    const repeats = Math.ceil((DECOMPRESS_SLICE * 3) / member.length);
    const bomb = new Uint8Array(Buffer.concat(Array.from({ length: repeats }, () => member)));
    expect(bomb.length).toBeGreaterThan(DECOMPRESS_SLICE * 2);

    const seen: number[] = [];
    await expect(
      decompress(bomb, 'gzip', 'multi-bomb.gz', { progress: (f) => seen.push(f) }, 500_000),
    ).rejects.toThrow(s.tooLarge('multi-bomb.gz'));
    // Aborted inside the first 16 KB slice before progress could advance to the rest of the input.
    expect(seen).toHaveLength(0);
  });

  it('batches progress updates and yields instead of yielding every 16 KiB sub-slice', async () => {
    const raw = new Uint8Array(200_000);
    let x = 0x12345678;
    for (let i = 0; i < raw.length; i++) {
      x ^= x << 13;
      x ^= x >>> 17;
      x ^= x << 5;
      raw[i] = x & 0xff;
    }
    const gz = new Uint8Array(zlib.gzipSync(raw));
    const subSlices = Math.ceil(gz.length / DECOMPRESS_SLICE);
    expect(subSlices).toBeGreaterThanOrEqual(8);

    const seen: number[] = [];
    const out = await decompress(gz, 'gzip', 'batched.gz', { progress: (f) => seen.push(f) });
    expect(join(out.chunks)).toEqual(raw);
    expect(seen.at(-1)).toBe(1);
    expect(seen.length).toBeLessThan(subSlices);
  });
});

// Any ToolError: its message is one of the tool's own.
const ToolErrorLike = /could not be decompressed|ends too early/;

describe('planFor', () => {
  const gz = new Uint8Array(zlib.gzipSync('x'));
  const z = new Uint8Array(zlib.deflateSync('x'));

  it('automatic: decompresses gzip whatever its name, compresses the rest', () => {
    expect(planFor(gz, 'download', options())).toEqual({ direction: 'decompress', format: 'gzip' });
    expect(planFor(utf8('hello'), 'a.txt', options())).toEqual({
      direction: 'compress',
      format: 'gzip',
    });
    expect(planFor(utf8('hello'), 'a.txt', options({ format: 'zlib' }))).toEqual({
      direction: 'compress',
      format: 'zlib',
    });
  });

  it('automatic: decompresses zlib only under a zlib extension', () => {
    expect(planFor(z, 'data.zz', options())).toEqual({ direction: 'decompress', format: 'zlib' });
    expect(planFor(z, 'data.bin', options()).direction).toBe('compress');
    expect(planFor(utf8('x^ text'), 'a.txt', options()).direction).toBe('compress');
  });

  it('forced directions', () => {
    expect(planFor(gz, 'a.gz', options({ direction: 'compress' })).direction).toBe('compress');
    expect(planFor(z, 'a', options({ direction: 'decompress' })).format).toBe('zlib');
    expect(planFor(utf8('?'), 'a', options({ direction: 'decompress' })).format).toBe('deflate');
  });
});

describe('names', () => {
  it('adds the extension of each format', () => {
    expect(compressedName('report.tar', 'gzip')).toBe('report.tar.gz');
    expect(compressedName('a', 'zlib')).toBe('a.zz');
    expect(compressedName('a.txt', 'deflate')).toBe('a.txt.deflate');
  });

  it('strips or maps the compressed extension', () => {
    expect(decompressedName('report.tar.gz', null)).toBe('report.tar');
    expect(decompressedName('site.tgz', null)).toBe('site.tar');
    expect(decompressedName('logo.SVGZ', null)).toBe('logo.svg');
    expect(decompressedName('data.zz', null)).toBe('data');
  });

  it('falls back to the stored name, then to a suffix', () => {
    expect(decompressedName('download', 'notes.txt')).toBe('notes.txt');
    expect(decompressedName('blob.bin', null)).toBe('blob-decompressed.bin');
    expect(decompressedName('constructor', null)).toBe('constructor-decompressed');
  });

  it('keeps only a safe last segment of a stored name', () => {
    const header = (name: string) => {
      const bytes = new Uint8Array(10 + name.length + 1);
      bytes.set([0x1f, 0x8b, 8, 0x08]);
      for (let i = 0; i < name.length; i++) bytes[10 + i] = name.charCodeAt(i);
      return bytes;
    };
    expect(gzipStoredName(header('../../etc/passwd'))).toBe('passwd');
    expect(gzipStoredName(header('C:\\x\\a\u0007b.txt'))).toBe('ab.txt');
    expect(gzipStoredName(header('..'))).toBeNull();
    expect(gzipStoredName(utf8('plain'))).toBeNull();
  });
});
