import { describe, expect, it } from 'vitest';
import { byteHex, dumpRows, formatDump, formatOffset, printable, toHex } from './index';

const bytes = (...values: number[]) => new Uint8Array(values);

describe('byteHex and toHex', () => {
  it('writes two lowercase digits per byte', () => {
    expect(byteHex(0)).toBe('00');
    expect(byteHex(0x0a)).toBe('0a');
    expect(byteHex(255)).toBe('ff');
    expect(toHex(bytes(0x89, 0x50, 0x4e, 0x47))).toBe('89 50 4e 47');
    expect(toHex(bytes(1, 2), '')).toBe('0102');
  });

  it('is empty for no bytes', () => {
    expect(toHex(new Uint8Array(0))).toBe('');
  });
});

describe('printable', () => {
  it('keeps printable ASCII and dots the rest', () => {
    expect(printable(0x41)).toBe('A');
    expect(printable(0x20)).toBe(' ');
    expect(printable(0x7e)).toBe('~');
    expect(printable(0x7f)).toBe('.');
    expect(printable(0x1f)).toBe('.');
    expect(printable(0xc3)).toBe('.');
  });
});

describe('formatOffset', () => {
  it('pads to the requested digits and keeps larger offsets whole', () => {
    expect(formatOffset(0)).toBe('00000000');
    expect(formatOffset(255)).toBe('000000FF');
    expect(formatOffset(0x1_0000_0000)).toBe('100000000');
    expect(formatOffset(16, 4)).toBe('0010');
    expect(formatOffset(-5)).toBe('00000000');
  });
});

describe('dumpRows', () => {
  it('splits into rows of 16 with a gap after the eighth byte', () => {
    const data = new Uint8Array(20).map((_, i) => i + 0x41);
    const rows = dumpRows(data, { offset: 0x100 });
    expect(rows).toHaveLength(2);
    expect(rows[0]?.offset).toBe(0x100);
    expect(rows[0]?.hex).toBe('41 42 43 44 45 46 47 48  49 4a 4b 4c 4d 4e 4f 50');
    expect(rows[0]?.ascii).toBe('ABCDEFGHIJKLMNOP');
    expect(rows[1]).toEqual({ offset: 0x110, hex: '51 52 53 54', ascii: 'QRST' });
  });

  it('honours the width and clamps nonsense widths', () => {
    expect(dumpRows(bytes(1, 2, 3, 4, 5), { width: 2 }).map((r) => r.hex)).toEqual([
      '01 02',
      '03 04',
      '05',
    ]);
    expect(dumpRows(bytes(1, 2), { width: 0 })).toHaveLength(2);
    expect(dumpRows(new Uint8Array(200), { width: 1000 })).toHaveLength(4);
    expect(dumpRows(bytes(1), { width: Number.NaN })[0]?.hex).toBe('01');
  });

  it('gives no rows for no bytes', () => {
    expect(dumpRows(new Uint8Array(0))).toEqual([]);
    expect(formatDump(new Uint8Array(0))).toBe('');
  });

  it('handles a large buffer without losing bytes', () => {
    const data = new Uint8Array(1 << 20).map((_, i) => i & 0xff);
    const rows = dumpRows(data);
    expect(rows).toHaveLength(65536);
    expect(rows.at(-1)?.offset).toBe((1 << 20) - 16);
    expect(rows.at(-1)?.hex.endsWith('ff')).toBe(true);
  });
});

describe('formatDump', () => {
  it('matches the classic layout, padding a short last row', () => {
    const data = new TextEncoder().encode('Hello, world!\n€');
    expect(formatDump(data)).toBe(
      [
        '00000000  48 65 6c 6c 6f 2c 20 77  6f 72 6c 64 21 0a e2 82  |Hello, world!...|',
        '00000010  ac                                                |.|',
      ].join('\n'),
    );
  });

  it('pads narrow rows without the middle gap', () => {
    expect(formatDump(bytes(0x41, 0x42, 0x43), { width: 4, offsetDigits: 4 })).toBe(
      '0000  41 42 43     |ABC|',
    );
  });
});
