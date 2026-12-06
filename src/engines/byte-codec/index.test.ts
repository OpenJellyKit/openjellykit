import { describe, expect, it } from 'vitest';
import {
  codePoints,
  decodeUtf8,
  formatNumbers,
  fromCodePoints,
  parseBytes,
  parseCodePoints,
  utf8Bytes,
} from './index';

const list = (bytes: Uint8Array) => Array.from(bytes);

describe('formatNumbers', () => {
  it('writes UTF-8 bytes in every radix', () => {
    const bytes = utf8Bytes('Hé');
    expect(formatNumbers(bytes, { radix: 'hex', separator: ' ', minDigits: 2 })).toBe('48 c3 a9');
    expect(formatNumbers(bytes, { radix: 'binary', separator: ' ', minDigits: 8 })).toBe(
      '01001000 11000011 10101001',
    );
    expect(formatNumbers(bytes, { radix: 'octal', separator: ',', minDigits: 3 })).toBe(
      '110,303,251',
    );
    expect(formatNumbers(bytes, { radix: 'decimal', separator: ' ' })).toBe('72 195 169');
  });

  it('applies prefix and upper case', () => {
    expect(
      formatNumbers([0x0a, 0xff], {
        radix: 'hex',
        separator: '',
        prefix: '0x',
        uppercase: true,
        minDigits: 2,
      }),
    ).toBe('0x0A0xFF');
  });

  it('formats nothing as an empty string', () => {
    expect(formatNumbers([], { radix: 'hex', separator: ' ' })).toBe('');
  });
});

describe('code points', () => {
  it('counts an astral character as one code point', () => {
    expect(codePoints('a😀é')).toEqual([0x61, 0x1f600, 0xe9]);
    expect(fromCodePoints([0x61, 0x1f600, 0xe9])).toBe('a😀é');
  });

  it('rebuilds very long text without overflowing the stack', () => {
    const text = '日本😀'.repeat(100_000);
    expect(fromCodePoints(codePoints(text))).toBe(text);
  });

  it('parses U+ notation, 0x and plain hex', () => {
    expect(parseCodePoints('U+0048 u+1F600 0x41 e9', 'hex')).toEqual([0x48, 0x1f600, 0x41, 0xe9]);
    expect(parseCodePoints('U+0048U+0069', 'hex')).toEqual([0x48, 0x69]);
    expect(parseCodePoints('72, 128512', 'decimal')).toEqual([72, 128512]);
  });

  it('refuses surrogates and values beyond U+10FFFF', () => {
    expect(() => parseCodePoints('D83D', 'hex')).toThrow(/surrogate/);
    expect(() => parseCodePoints('110000', 'hex')).toThrow(/beyond the last Unicode code point/);
    expect(() => parseCodePoints('99999999999999999999999999', 'decimal')).toThrow(/beyond/);
    expect(parseCodePoints('10FFFF', 'hex')).toEqual([0x10ffff]);
  });

  it('names a token that is not a number', () => {
    expect(() => parseCodePoints('41 zz', 'hex')).toThrow('“zz” is not a hexadecimal number.');
  });
});

describe('parseBytes', () => {
  it('reads hex with or without separators and prefixes', () => {
    const hello = [0x48, 0x65, 0x6c, 0x6c, 0x6f];
    expect(list(parseBytes('48 65 6c 6c 6f', 'hex'))).toEqual(hello);
    expect(list(parseBytes('48656C6C6F', 'hex'))).toEqual(hello);
    expect(list(parseBytes('0x48,0x65,0x6c,0x6c,0x6f', 'hex'))).toEqual(hello);
    expect(list(parseBytes('\\x48\\x65\\x6c\\x6c\\x6f', 'hex'))).toEqual(hello);
    expect(list(parseBytes('%48%65%6C%6C%6F', 'hex'))).toEqual(hello);
    expect(list(parseBytes('48:65-6c\n6c\t6f', 'hex'))).toEqual(hello);
    expect(list(parseBytes('a 0x5', 'hex'))).toEqual([10, 5]);
  });

  it('refuses an odd run of hex digits and non-hex characters', () => {
    expect(() => parseBytes('486', 'hex')).toThrow('“486” has an odd number of hex digits');
    expect(() => parseBytes('48 6g', 'hex')).toThrow('“6g” is not a hexadecimal number.');
  });

  it('reads binary groups, run together or not', () => {
    expect(list(parseBytes('01001000 01101001', 'binary'))).toEqual([72, 105]);
    expect(list(parseBytes('0100100001101001', 'binary'))).toEqual([72, 105]);
    expect(list(parseBytes('0b1001000 0b1101001', 'binary'))).toEqual([72, 105]);
    expect(() => parseBytes('110010000', 'binary')).toThrow(/whole bytes of 8 digits/);
    expect(() => parseBytes('0102', 'binary')).toThrow('“0102” is not a binary number.');
  });

  it('reads octal including C-style escapes and leading zeros', () => {
    expect(list(parseBytes('110 151', 'octal'))).toEqual([72, 105]);
    expect(list(parseBytes('\\110\\151', 'octal'))).toEqual([72, 105]);
    expect(list(parseBytes('0110 0151', 'octal'))).toEqual([72, 105]);
    expect(list(parseBytes('110151', 'octal'))).toEqual([72, 105]);
    expect(() => parseBytes('777', 'octal')).toThrow('“777” is larger than one byte (255).');
    expect(() => parseBytes('1234', 'octal')).toThrow(/whole bytes of 3 digits/);
  });

  it('reads decimal and refuses values over 255', () => {
    expect(list(parseBytes('72, 105, 0, 255', 'decimal'))).toEqual([72, 105, 0, 255]);
    expect(list(parseBytes('[72; 105]', 'decimal'))).toEqual([72, 105]);
    expect(() => parseBytes('256', 'decimal')).toThrow('“256” is larger than one byte (255).');
    expect(() => parseBytes('99999999999999999999', 'decimal')).toThrow(/larger than one byte/);
  });

  it('reads a decimal byte padded with many leading zeros', () => {
    expect(list(parseBytes('0000000072 00000000000105', 'decimal'))).toEqual([72, 105]);
    expect(() => parseBytes('0000000000256', 'decimal')).toThrow(/larger than one byte/);
  });

  it('reads nothing from empty or blank input', () => {
    expect(list(parseBytes('', 'hex'))).toEqual([]);
    expect(list(parseBytes('  \n ', 'decimal'))).toEqual([]);
  });

  it('handles a large input', () => {
    const hex = '41'.repeat(1_000_000);
    expect(parseBytes(hex, 'hex').length).toBe(1_000_000);
  });
});

describe('decodeUtf8', () => {
  it('decodes valid UTF-8 and reports nothing', () => {
    expect(decodeUtf8(utf8Bytes('héllo 😀 日本'))).toEqual({ text: 'héllo 😀 日本', invalid: [] });
  });

  it('keeps a byte order mark', () => {
    expect(decodeUtf8(Uint8Array.from([0xef, 0xbb, 0xbf, 0x41])).text).toBe('﻿A');
  });

  it('reports where each broken sequence starts, one per replacement character', () => {
    // a lone continuation byte, a truncated 3-byte sequence, an overlong lead, a surrogate
    const bytes = Uint8Array.from([0x41, 0x80, 0xe6, 0x97, 0x42, 0xc0, 0xaf, 0xed, 0xa0, 0x80]);
    const { text, invalid } = decodeUtf8(bytes);
    expect(invalid).toEqual([1, 2, 5, 6, 7, 8, 9]);
    expect([...text].filter((c) => c === '�').length).toBe(invalid.length);
    expect(text.startsWith('A��B')).toBe(true);
  });

  it('reports a sequence cut off at the end', () => {
    expect(decodeUtf8(Uint8Array.from([0xf0, 0x9f, 0x98])).invalid).toEqual([0]);
  });
});
