import { describe, expect, it } from 'vitest';
import { ToolError } from '@/lib/errors';
import {
  dumpSegments,
  findNext,
  hexOffset,
  inspectValues,
  offsetDigits,
  pageRange,
  pageReadout,
  parseOffset,
  parsePattern,
  type Reader,
} from './logic';
import type { Options } from './options';
import { s } from './strings';

const enc = new TextEncoder();

function reader(data: Uint8Array): Reader & { calls: number } {
  const fn = Object.assign(
    async (start: number, end: number) => {
      fn.calls++;
      return data.slice(start, end);
    },
    { calls: 0 },
  );
  return fn;
}

const options: Options = {
  offset: '',
  pageSize: '256',
  columns: '16',
  endian: 'little',
  find: '',
  findAs: 'hex',
};

describe('parseOffset', () => {
  it('reads hex, decimal, bare hex and offsets from the end', () => {
    expect(parseOffset('', 100)).toBe(0);
    expect(parseOffset('  ', 100)).toBe(0);
    expect(parseOffset('0x1F', 100)).toBe(31);
    expect(parseOffset('0X1f', 100)).toBe(31);
    expect(parseOffset('31', 100)).toBe(31);
    expect(parseOffset('1f', 100)).toBe(31);
    expect(parseOffset('1fh', 100)).toBe(31);
    expect(parseOffset('-1', 100)).toBe(99);
    expect(parseOffset('-0x10', 100)).toBe(84);
    expect(parseOffset('1_000', 2000)).toBe(1000);
    expect(parseOffset('0x1_0000_0000', 2 ** 33)).toBe(2 ** 32);
  });

  it('refuses nonsense and offsets outside the file', () => {
    expect(() => parseOffset('twelve', 100)).toThrow(s.badOffset('twelve'));
    expect(() => parseOffset('0x', 100)).toThrow(ToolError);
    expect(() => parseOffset('1.5', 100)).toThrow(ToolError);
    expect(() => parseOffset('100', 100)).toThrow(s.offsetPastEnd('100', '100'));
    expect(() => parseOffset('-101', 100)).toThrow(ToolError);
    expect(() => parseOffset('99999999999999999999', 100)).toThrow(ToolError);
    expect(() => parseOffset('1', 0)).toThrow(ToolError);
    expect(parseOffset('0', 0)).toBe(0);
  });
});

describe('offsets and pages', () => {
  it('widens the offset column for large files', () => {
    expect(offsetDigits(0)).toBe(8);
    expect(offsetDigits(0x1_0000_0000)).toBe(8);
    expect(offsetDigits(0x1_0000_0001)).toBe(9);
    expect(hexOffset(255, 1000)).toBe('0x000000FF');
  });

  it('reads one page plus what the inspector needs past the cursor', () => {
    expect(pageRange(0, 1000, 256)).toEqual({ start: 0, end: 256 });
    expect(pageRange(300, 1000, 256)).toEqual({ start: 256, end: 512 });
    expect(pageRange(510, 1000, 256)).toEqual({ start: 256, end: 518 });
    expect(pageRange(995, 1000, 256)).toEqual({ start: 768, end: 1000 });
  });
});

describe('parsePattern', () => {
  it('reads hex with or without spaces, and text as UTF-8', () => {
    expect([...parsePattern('50 4B 03 04', 'hex')]).toEqual([0x50, 0x4b, 3, 4]);
    expect([...parsePattern('504b0304', 'hex')]).toEqual([0x50, 0x4b, 3, 4]);
    expect([...parsePattern('é😀', 'text')]).toEqual([...enc.encode('é😀')]);
    expect([...parsePattern(' x ', 'text')]).toEqual([32, 120, 32]);
  });

  it('refuses empty, invalid and overlong patterns', () => {
    expect(() => parsePattern('', 'hex')).toThrow(s.emptyPattern);
    expect(() => parsePattern('   ', 'text')).toThrow(s.emptyPattern);
    expect(() => parsePattern('zz', 'hex')).toThrow(ToolError);
    expect(() => parsePattern('a'.repeat(1025), 'text')).toThrow(s.patternTooLong);
  });
});

describe('findNext', () => {
  const data = enc.encode('..needle....needle..');

  it('finds the first match at or after the cursor', async () => {
    const needle = enc.encode('needle');
    expect(await findNext(reader(data), data.length, needle, 0)).toEqual({
      offset: 2,
      wrapped: false,
    });
    expect(await findNext(reader(data), data.length, needle, 3)).toEqual({
      offset: 12,
      wrapped: false,
    });
    expect(await findNext(reader(data), data.length, needle, 13)).toEqual({
      offset: 2,
      wrapped: true,
    });
  });

  it('finds a match that straddles a chunk boundary', async () => {
    const needle = enc.encode('needle');
    for (const chunk of [1, 2, 3, 4, 5, 7]) {
      expect(await findNext(reader(data), data.length, needle, 3, { chunk })).toEqual({
        offset: 12,
        wrapped: false,
      });
    }
  });

  it('wraps only as far as needed and reports no match', async () => {
    const one = enc.encode('abcXabc');
    expect(await findNext(reader(one), one.length, enc.encode('abc'), 1)).toEqual({
      offset: 4,
      wrapped: false,
    });
    expect(await findNext(reader(one), one.length, enc.encode('abc'), 5)).toEqual({
      offset: 0,
      wrapped: true,
    });
    expect(await findNext(reader(one), one.length, enc.encode('zzz'), 0)).toBeNull();
    expect(await findNext(reader(one), one.length, enc.encode('abcXabcX'), 0)).toBeNull();
    expect(await findNext(reader(one), one.length, new Uint8Array(0), 0)).toBeNull();
  });

  it('finds the match at the cursor again only after wrapping', async () => {
    const only = enc.encode('...key...');
    expect(await findNext(reader(only), only.length, enc.encode('key'), 4)).toEqual({
      offset: 3,
      wrapped: true,
    });
  });

  it('searches a large buffer in chunks and reports progress', async () => {
    const big = new Uint8Array(10 * 1024 * 1024);
    big.set([0xde, 0xad, 0xbe, 0xef], big.length - 4);
    const read = reader(big);
    const seen: number[] = [];
    const result = await findNext(read, big.length, Uint8Array.from([0xde, 0xad, 0xbe, 0xef]), 0, {
      progress: (f) => seen.push(f),
    });
    expect(result).toEqual({ offset: big.length - 4, wrapped: false });
    expect(read.calls).toBe(3);
    expect(seen.every((f, i) => f > 0 && f <= 1 && (i === 0 || f >= (seen[i - 1] ?? 0)))).toBe(
      true,
    );
  });

  it('stops when cancelled', async () => {
    const controller = new AbortController();
    controller.abort();
    await expect(
      findNext(reader(data), data.length, enc.encode('needle'), 0, { signal: controller.signal }),
    ).rejects.toThrow();
  });
});

describe('inspectValues', () => {
  const values = (bytes: number[], little = true) =>
    Object.fromEntries(
      inspectValues(Uint8Array.from(bytes), little).map((r) => [r.label, r.value]),
    );

  it('reads integers in both byte orders', () => {
    const v = values([0x01, 0x02, 0x03, 0x04, 0x05, 0x06, 0x07, 0x88]);
    expect(v[s.uint8]).toBe('1');
    expect(v[s.uint16]).toBe(String(0x0201));
    expect(v[s.uint32]).toBe(String(0x04030201));
    expect(v[s.uint64]).toBe(0x8807060504030201n.toString());
    expect(v[s.int64]).toBe((0x8807060504030201n - (1n << 64n)).toString());
    const b = values([0x01, 0x02, 0x03, 0x04, 0x05, 0x06, 0x07, 0x88], false);
    expect(b[s.uint16]).toBe(String(0x0102));
    expect(b[s.uint32]).toBe(String(0x01020304));
    expect(b[s.uint64]).toBe(0x0102030405060788n.toString());
  });

  it('reads signed values and floats', () => {
    const v = values([0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff]);
    expect(v[s.int8]).toBe('-1');
    expect(v[s.int16]).toBe('-1');
    expect(v[s.int32]).toBe('-1');
    expect(v[s.int64]).toBe('-1');
    expect(v[s.uint64]).toBe('18446744073709551615');
    expect(v[s.float64]).toBe('NaN');
    expect(values([0, 0, 0x80, 0x3f])[s.float32]).toBe('1');
    expect(values([0, 0, 0, 0, 0, 0, 0xf0, 0x3f])[s.float64]).toBe('1');
    expect(values([0, 0, 0x80, 0x7f])[s.float32]).toBe('+∞');
    expect(values([0, 0, 0, 0x80])[s.float32]).toBe('-0');
    expect(values([0xc3])[s.binary]).toBe('11000011');
  });

  it('says when the file ends before a value does', () => {
    const v = values([0x41, 0x42]);
    expect(v[s.uint16]).toBe('16961');
    expect(v[s.uint32]).toBe(s.notEnoughBytes);
    expect(v[s.float64]).toBe(s.notEnoughBytes);
    expect(values([])[s.utf8]).toBe(s.notEnoughBytes);
  });

  it('decodes the UTF-8 character at the cursor', () => {
    expect(values([...enc.encode('é!')])[s.utf8]).toBe('é (U+00E9)');
    expect(values([...enc.encode('😀')])[s.utf8]).toBe('😀 (U+1F600)');
    expect(values([0x0a])[s.utf8]).toBe(s.controlChar('U+000A'));
    expect(values([0x80, 0x41])[s.utf8]).toBe(s.notUtf8);
    expect(values([0xf0, 0x9f])[s.utf8]).toBe(s.notUtf8);
  });
});

describe('dumpSegments and pageReadout', () => {
  const text = (segments: { text: string }[]) => segments.map((x) => x.text).join('');

  it('lays out rows and marks the selection in both columns', () => {
    const bytes = enc.encode('Hello, world!');
    const segments = dumpSegments(bytes, 0, bytes.length, 16, { from: 7, length: 5 });
    expect(text(segments)).toBe(
      '00000000  48 65 6c 6c 6f 2c 20 77  6f 72 6c 64 21           Hello, world!',
    );
    const hits = segments.filter((x) => x.tone === 'hit').map((x) => x.text);
    expect(hits).toEqual(['77', '6f', '72', '6c', '64', 'w', 'o', 'r', 'l', 'd']);
  });

  it('uses eight columns and file offsets', () => {
    const bytes = Uint8Array.from({ length: 10 }, (_, i) => i);
    const segments = dumpSegments(bytes, 0x100, 0x200, 8, { from: 0x109, length: 1 });
    expect(text(segments).split('\n')).toEqual([
      '00000100  00 01 02 03 04 05 06 07  ........',
      '00000108  08 09                    ..',
    ]);
  });

  it('builds a page readout with the values at the cursor', () => {
    const data = Uint8Array.from({ length: 600 }, (_, i) => i & 0xff);
    const { start, end } = pageRange(300, data.length, 256);
    const readout = pageReadout({
      bytes: data.slice(start, end),
      start,
      size: data.length,
      cursor: 300,
      selectionLength: 1,
      options,
    });
    expect(readout.summary?.text).toBe(s.pageSummary('0x00000100', '0x000001FF', '600 B'));
    const rows = readout.sections[1];
    expect(rows?.kind === 'rows' && rows.rows[0]?.value).toBe(String(300 & 0xff));
    const last = pageReadout({
      bytes: data.slice(512, 600),
      start: 512,
      size: 600,
      cursor: 599,
      selectionLength: 1,
      options,
    });
    expect(last.summary?.text).toBe(s.pageSummary('0x00000200', '0x00000257', '600 B'));
    const lastRows = last.sections[1];
    expect(lastRows?.kind === 'rows' && lastRows.rows[2]?.value).toBe(s.notEnoughBytes);
  });

  it('says when the file is empty', () => {
    expect(
      pageReadout({
        bytes: new Uint8Array(0),
        start: 0,
        size: 0,
        cursor: 0,
        selectionLength: 1,
        options,
      }).summary?.text,
    ).toBe(s.emptyFile);
  });
});
