import { describe, expect, it } from 'vitest';
import { BOM_BYTES, detectBom, isUtf8, prependBom, stripBom, UNIT_WIDTH } from '.';

const bytes = (...values: number[]) => new Uint8Array(values);
const utf8 = (text: string) => new TextEncoder().encode(text);

describe('detectBom', () => {
  it('finds each mark', () => {
    expect(detectBom(bytes(0xef, 0xbb, 0xbf, 0x41))).toEqual({ encoding: 'utf-8', length: 3 });
    expect(detectBom(bytes(0xff, 0xfe, 0x41, 0x00))).toEqual({ encoding: 'utf-16le', length: 2 });
    expect(detectBom(bytes(0xfe, 0xff, 0x00, 0x41))).toEqual({ encoding: 'utf-16be', length: 2 });
    expect(detectBom(bytes(0xff, 0xfe, 0x00, 0x00, 0x41, 0, 0, 0))).toEqual({
      encoding: 'utf-32le',
      length: 4,
    });
    expect(detectBom(bytes(0x00, 0x00, 0xfe, 0xff))).toEqual({ encoding: 'utf-32be', length: 4 });
  });

  it('agrees with TextEncoder for UTF-8 text starting with U+FEFF', () => {
    expect(detectBom(utf8('﻿héllo'))?.encoding).toBe('utf-8');
  });

  it('finds nothing in plain, empty, short or partial input', () => {
    expect(detectBom(utf8('hello'))).toBeNull();
    expect(detectBom(new Uint8Array(0))).toBeNull();
    expect(detectBom(bytes(0xef, 0xbb))).toBeNull();
    expect(detectBom(bytes(0xff))).toBeNull();
    expect(detectBom(bytes(0x00, 0x00, 0xfe))).toBeNull();
  });

  it('does not find a mark that is not at the start', () => {
    expect(detectBom(bytes(0x41, 0xef, 0xbb, 0xbf))).toBeNull();
  });
});

describe('stripBom and prependBom', () => {
  it('round-trips every encoding', () => {
    const body = utf8('Zoë 🦊');
    for (const encoding of Object.keys(BOM_BYTES) as (keyof typeof BOM_BYTES)[]) {
      const marked = prependBom(body, encoding);
      expect(marked.length).toBe(body.length + BOM_BYTES[encoding].length);
      expect(detectBom(marked)?.encoding).toBe(encoding);
      expect(stripBom(marked)).toEqual(body);
    }
  });

  it('strips only one mark', () => {
    const twice = prependBom(prependBom(utf8('x'), 'utf-8'), 'utf-8');
    expect(stripBom(twice)).toEqual(prependBom(utf8('x'), 'utf-8'));
  });

  it('returns the same bytes when there is no mark', () => {
    const plain = utf8('abc');
    expect(stripBom(plain)).toBe(plain);
  });

  it('handles empty input', () => {
    expect(prependBom(new Uint8Array(0), 'utf-8')).toEqual(bytes(0xef, 0xbb, 0xbf));
    expect(stripBom(bytes(0xef, 0xbb, 0xbf))).toEqual(new Uint8Array(0));
  });

  it('knows each unit width', () => {
    expect(UNIT_WIDTH['utf-16be']).toBe(2);
    expect(UNIT_WIDTH['utf-32le']).toBe(4);
  });
});

describe('isUtf8', () => {
  it('accepts UTF-8 and rejects Latin-1 and lone surrogates', () => {
    expect(isUtf8(utf8('日本語 ✓'))).toBe(true);
    expect(isUtf8(new Uint8Array(0))).toBe(true);
    expect(isUtf8(bytes(0x63, 0x61, 0x66, 0xe9))).toBe(false);
    expect(isUtf8(bytes(0xed, 0xa0, 0x80))).toBe(false);
  });
});
