import { describe, expect, it } from 'vitest';
import { countEndings, convertEndings, describeEndings } from './logic';
import { s } from './strings';

const utf8 = (text: string) => new TextEncoder().encode(text);
const text = (bytes: Uint8Array) => new TextDecoder('utf-8', { ignoreBOM: true }).decode(bytes);
const to = (target: 'lf' | 'crlf' | 'cr') => ({ target });

function utf16(textValue: string, littleEndian: boolean): Uint8Array {
  const out = new Uint8Array(2 + textValue.length * 2);
  out.set(littleEndian ? [0xff, 0xfe] : [0xfe, 0xff]);
  const view = new DataView(out.buffer);
  for (let i = 0; i < textValue.length; i++) {
    view.setUint16(2 + i * 2, textValue.charCodeAt(i), littleEndian);
  }
  return out;
}

describe('countEndings', () => {
  it('counts each kind, CRLF once', () => {
    expect(countEndings(utf8('a\r\nb\nc\rd\r\n'))).toEqual({ crlf: 2, lf: 1, cr: 1 });
  });

  it('treats LF CR as two breaks, not one', () => {
    expect(countEndings(utf8('a\n\rb'))).toEqual({ crlf: 0, lf: 1, cr: 1 });
  });

  it('handles empty input and a lone CR at the end', () => {
    expect(countEndings(new Uint8Array(0))).toEqual({ crlf: 0, lf: 0, cr: 0 });
    expect(countEndings(utf8('x\r'))).toEqual({ crlf: 0, lf: 0, cr: 1 });
  });

  it('reads UTF-16 by its byte order mark', () => {
    expect(countEndings(utf16('a\r\nb\nc', true))).toEqual({ crlf: 1, lf: 1, cr: 0 });
    expect(countEndings(utf16('a\r\nb\nc', false))).toEqual({ crlf: 1, lf: 1, cr: 0 });
  });

  it('does not see a break in a UTF-16 unit whose low byte is 0x0A', () => {
    // U+0A0A (Gurmukhi) encodes as 0A 0A: one character, no line break.
    expect(countEndings(utf16('ਊഊ', true))).toEqual({ crlf: 0, lf: 0, cr: 0 });
  });
});

describe('describeEndings', () => {
  it('names one style, a mix, or none', () => {
    expect(describeEndings({ crlf: 3, lf: 0, cr: 0 })).toBe(s.onlyStyle('crlf', 3));
    expect(describeEndings({ crlf: 2, lf: 1, cr: 0 })).toBe(
      s.mixedStyles(`${s.stylePart('crlf', 2)}, ${s.stylePart('lf', 1)}`),
    );
    expect(describeEndings({ crlf: 0, lf: 0, cr: 0 })).toBe(s.noBreaks);
  });
});

describe('convertEndings', () => {
  const mixed = utf8('one\r\ntwo\nthree\rfour\r\n');

  it('converts to each style', () => {
    expect(text(convertEndings(mixed, 'm', to('lf')))).toBe('one\ntwo\nthree\nfour\n');
    expect(text(convertEndings(mixed, 'm', to('crlf')))).toBe('one\r\ntwo\r\nthree\r\nfour\r\n');
    expect(text(convertEndings(mixed, 'm', to('cr')))).toBe('one\rtwo\rthree\rfour\r');
  });

  it('keeps non-ASCII text and a UTF-8 mark byte for byte', () => {
    const input = utf8('﻿Zoë\r\n日本語 🦊\r\nКиїв');
    const out = convertEndings(input, 'u', to('lf'));
    expect(text(out)).toBe('﻿Zoë\n日本語 🦊\nКиїв');
  });

  it('keeps bytes that are not UTF-8 (Latin-1)', () => {
    const latin = new Uint8Array([0x63, 0x61, 0x66, 0xe9, 0x0d, 0x0a, 0xe9]);
    expect([...convertEndings(latin, 'l', to('lf'))]).toEqual([0x63, 0x61, 0x66, 0xe9, 0x0a, 0xe9]);
  });

  it('converts UTF-16 LE and BE', () => {
    expect(convertEndings(utf16('a\r\nb\rc', true), 'w', to('lf'))).toEqual(utf16('a\nb\nc', true));
    expect(convertEndings(utf16('a\nb', false), 'w', to('crlf'))).toEqual(utf16('a\r\nb', false));
  });

  it('converts UTF-32 LE', () => {
    const input = new Uint8Array([0xff, 0xfe, 0, 0, 0x61, 0, 0, 0, 0x0a, 0, 0, 0, 0x62, 0, 0, 0]);
    const out = convertEndings(input, 'w', to('crlf'));
    expect([...out]).toEqual([
      0xff, 0xfe, 0, 0, 0x61, 0, 0, 0, 0x0d, 0, 0, 0, 0x0a, 0, 0, 0, 0x62, 0, 0, 0,
    ]);
  });

  it('handles breaks at the very start and end, and blank lines', () => {
    expect(text(convertEndings(utf8('\n\nx\n'), 'b', to('crlf')))).toBe('\r\n\r\nx\r\n');
    expect(text(convertEndings(utf8('\r\n'), 'b', to('lf')))).toBe('\n');
  });

  it('round-trips a large file', () => {
    const line = 'The quick brown fox, jumps 🦊 over\n';
    const big = utf8(line.repeat(100_000));
    const crlf = convertEndings(big, 'big', to('crlf'));
    expect(countEndings(crlf)).toEqual({ crlf: 100_000, lf: 0, cr: 0 });
    expect(convertEndings(crlf, 'big', to('lf'))).toEqual(big);
  });

  it('refuses a file that already uses the chosen style or has no breaks', () => {
    expect(() => convertEndings(utf8('a\nb\n'), 'unix.txt', to('lf'))).toThrow(
      s.alreadyStyle('unix.txt', 'lf'),
    );
    // A file with no line break at all does not "use" any style; it says so instead.
    expect(() => convertEndings(utf8('one line'), 'one.txt', to('crlf'))).toThrow(
      s.noBreaksToChange('one.txt'),
    );
    expect(() => convertEndings(new Uint8Array(0), 'e.txt', to('cr'))).toThrow(
      s.noBreaksToChange('e.txt'),
    );
  });

  it('refuses binary files and damaged UTF-16', () => {
    const binary = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00]);
    expect(() => convertEndings(binary, 'image.png', to('lf'))).toThrow(s.looksBinary('image.png'));
    const odd = new Uint8Array([0xff, 0xfe, 0x61, 0x00, 0x0a]);
    expect(() => convertEndings(odd, 'odd.txt', to('lf'))).toThrow(s.oddLength('odd.txt'));
  });
});
