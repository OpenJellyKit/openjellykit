import { describe, expect, it } from 'vitest';
import { ToolError } from '@/lib/errors';
import {
  CHUNK_BYTES,
  MAX_STREAM_BYTES,
  contentSource,
  defaultFileName,
  fileName,
  mimeFor,
  patternBytes,
  sizeInBytes,
  type ChunkSource,
} from './logic';
import { s } from './strings';

function whole(source: ChunkSource): Uint8Array {
  const out = new Uint8Array(source.size);
  for (let offset = 0; offset < source.size; offset += CHUNK_BYTES) {
    const chunk = source.chunk(offset);
    expect(chunk.length).toBe(Math.min(CHUNK_BYTES, source.size - offset));
    out.set(chunk, offset);
  }
  return out;
}

function message(run: () => unknown): string {
  try {
    run();
  } catch (error) {
    expect(error).toBeInstanceOf(ToolError);
    return (error as ToolError).message;
  }
  throw new Error('expected a ToolError');
}

describe('sizeInBytes', () => {
  it('converts decimal and binary units exactly', () => {
    expect(sizeInBytes(10, 'MiB')).toBe(10_485_760);
    expect(sizeInBytes(10, 'MB')).toBe(10_000_000);
    expect(sizeInBytes(1.5, 'KB')).toBe(1500);
    expect(sizeInBytes(0.1, 'KB')).toBe(100);
    expect(sizeInBytes(2, 'GiB')).toBe(2_147_483_648);
    expect(sizeInBytes(0, 'B')).toBe(0);
    expect(sizeInBytes(256, 'GiB')).toBe(MAX_STREAM_BYTES);
  });

  it('refuses fractions of a byte, negatives and sizes past the limit', () => {
    expect(message(() => sizeInBytes(1.5, 'B'))).toBe(s.notWholeBytes('1.5'));
    expect(message(() => sizeInBytes(0.0001, 'KB'))).toBe(s.notWholeBytes('0.1'));
    expect(message(() => sizeInBytes(-1, 'B'))).toBe(s.badSize);
    expect(message(() => sizeInBytes(Number.NaN, 'MB'))).toBe(s.badSize);
    expect(message(() => sizeInBytes(257, 'GiB'))).toBe(s.tooLarge);
  });
});

describe('contentSource', () => {
  it('fills with zeros, to the exact size across chunk edges', () => {
    const size = CHUNK_BYTES * 2 + 7;
    const bytes = whole(contentSource(size, 'zeros', null));
    expect(bytes.length).toBe(size);
    expect(bytes.every((byte) => byte === 0)).toBe(true);
  });

  it('makes an empty file', () => {
    expect(whole(contentSource(0, 'zeros', null)).length).toBe(0);
    expect(whole(contentSource(0, 'text', patternBytes('x'))).length).toBe(0);
  });

  it('repeats text without a seam at chunk boundaries, Unicode included', () => {
    const text = 'héllo 🌍 ';
    const pattern = patternBytes(text);
    expect(pattern.length).toBe(12);
    const size = CHUNK_BYTES * 2 + 5;
    const bytes = whole(contentSource(size, 'text', pattern));
    const expected = new Uint8Array(size);
    for (let index = 0; index < size; index++)
      expected[index] = pattern[index % pattern.length] as number;
    expect(bytes).toEqual(expected);
    // A small file is the first copies of the text, cut at the size.
    const small = whole(contentSource(15, 'text', patternBytes('abc\n')));
    expect(new TextDecoder().decode(small)).toBe('abc\nabc\nabc\nabc');
  });

  it('takes random bytes from the generator it is given, one chunk at a time', () => {
    const requests: number[] = [];
    const fake = (count: number) => {
      requests.push(count);
      return new Uint8Array(count).fill(0xab);
    };
    const bytes = whole(contentSource(CHUNK_BYTES + 3, 'random', null, fake));
    expect(requests).toEqual([CHUNK_BYTES, 3]);
    expect(bytes.every((byte) => byte === 0xab)).toBe(true);
  });

  it('uses the cryptographic generator by default', () => {
    const chunk = contentSource(4096, 'random', null).chunk(0);
    expect(chunk.length).toBe(4096);
    // 4 KB of real random data is never all one value.
    expect(new Set(chunk).size).toBeGreaterThan(100);
  });

  it('refuses empty and oversized text', () => {
    expect(message(() => patternBytes(''))).toBe(s.emptyPattern);
    expect(message(() => patternBytes('x'.repeat(64 * 1024 + 1)))).toBe(s.patternTooLong);
    expect(message(() => contentSource(10, 'text', null))).toBe(s.emptyPattern);
  });
});

describe('names', () => {
  it('states the size in the default name', () => {
    expect(defaultFileName(10, 'MiB', 'random')).toBe('random-10MiB.bin');
    expect(defaultFileName(1.5, 'KB', 'text')).toBe('text-1_5KB.txt');
    expect(fileName('  ', 0, 'B', 'zeros')).toBe('zeros-0B.bin');
  });

  it('keeps a chosen name but strips path separators and control characters', () => {
    expect(fileName('upload-test.dat', 1, 'MB', 'zeros')).toBe('upload-test.dat');
    expect(fileName('../../etc/pass\u0000wd', 1, 'MB', 'zeros')).toBe('....etcpasswd');
    expect(fileName('résumé 📄.txt', 1, 'MB', 'text')).toBe('résumé 📄.txt');
  });

  it('labels text as text and everything else as binary', () => {
    expect(mimeFor('text')).toBe('text/plain');
    expect(mimeFor('zeros')).toBe('application/octet-stream');
  });
});
