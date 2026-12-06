import { describe, expect, it } from 'vitest';
import { ToolError } from '@/lib/errors';
import { caesar, rot47, transform } from './logic';
import type { Options } from './options';

const base: Options = { cipher: 'rot13', shift: 3, direction: 'encode', rotateDigits: false };

describe('ROT13', () => {
  it('matches known answers', () => {
    expect(transform('Hello, World!', base)).toBe('Uryyb, Jbeyq!');
    expect(transform('Why did the chicken cross the road?', base)).toBe(
      'Jul qvq gur puvpxra pebff gur ebnq?',
    );
    expect(transform('ABCDEFGHIJKLMNOPQRSTUVWXYZ', base)).toBe('NOPQRSTUVWXYZABCDEFGHIJKLM');
    expect(transform('abcdefghijklmnopqrstuvwxyz', base)).toBe('nopqrstuvwxyzabcdefghijklm');
  });

  it('is its own inverse', () => {
    const text = 'The quick brown fox jumps over 13 lazy dogs.\n\tTabs and lines stay.';
    expect(transform(transform(text, base), base)).toBe(text);
  });

  it('leaves digits alone unless ROT5 is on', () => {
    expect(transform('Room 101', base)).toBe('Ebbz 101');
    expect(transform('Room 101', { ...base, rotateDigits: true })).toBe('Ebbz 656');
    expect(transform('0123456789', { ...base, rotateDigits: true })).toBe('5678901234');
  });

  it('passes accents, other scripts and emoji through untouched', () => {
    expect(transform('Café 東京 Ωmega 🎉 naïve', base)).toBe('Pnsé 東京 Ωzrtn 🎉 anïir');
    expect(transform('👨\u200d👩\u200d👧 𝒜', base)).toBe('👨\u200d👩\u200d👧 𝒜');
  });

  it('returns empty text for empty input', () => {
    expect(transform('', base)).toBe('');
    expect(transform('  \n ', base)).toBe('  \n ');
  });

  it('handles a large input', () => {
    const big = 'Attack at dawn. '.repeat(100_000);
    const out = transform(big, base);
    expect(out.length).toBe(big.length);
    expect(out.slice(0, 16)).toBe('Nggnpx ng qnja. ');
  });
});

describe('Caesar shift', () => {
  const caesarOptions: Options = { ...base, cipher: 'caesar' };

  it('shifts by three, the textbook example', () => {
    expect(transform('VENI VIDI VICI', caesarOptions)).toBe('YHQL YLGL YLFL');
    expect(transform('xyz XYZ', caesarOptions)).toBe('abc ABC');
  });

  it('decodes by shifting back', () => {
    expect(transform('YHQL YLGL YLFL', { ...caesarOptions, direction: 'decode' })).toBe(
      'VENI VIDI VICI',
    );
  });

  it('round-trips for every shift', () => {
    const text = 'Pack my box with five dozen liquor jugs!';
    for (let shift = 1; shift <= 25; shift++) {
      const encoded = transform(text, { ...caesarOptions, shift });
      expect(transform(encoded, { ...caesarOptions, shift, direction: 'decode' })).toBe(text);
    }
  });

  it('wraps at both ends of the alphabet', () => {
    expect(transform('a z A Z', { ...caesarOptions, shift: 1 })).toBe('b a B A');
    expect(transform('a z A Z', { ...caesarOptions, shift: 25 })).toBe('z y Z Y');
  });

  it('ignores the ROT5 option outside ROT13', () => {
    expect(transform('a1', { ...caesarOptions, shift: 1, rotateDigits: true })).toBe('b1');
  });

  it('refuses a shift out of range, with a message', () => {
    for (const shift of [0, 26, -1, 2.5, Number.NaN]) {
      expect(() => transform('abc', { ...caesarOptions, shift })).toThrow(ToolError);
      expect(() => transform('abc', { ...caesarOptions, shift })).toThrow(
        'Choose a shift from 1 to 25.',
      );
    }
  });

  it('normalises any shift in the helper', () => {
    expect(caesar('abc', 27)).toBe('bcd');
    expect(caesar('abc', -27)).toBe('zab');
    expect(caesar('abc', 0)).toBe('abc');
  });
});

describe('ROT47', () => {
  it('matches known answers', () => {
    expect(rot47('Hello, World!')).toBe('w6==@[ (@C=5P');
    expect(rot47('The Quick Brown Fox Jumps Over The Lazy Dog.')).toBe(
      '%96 \"F:4< qC@H? u@I yF>AD ~G6C %96 {2KJ s@8]',
    );
    expect(rot47('!~')).toBe('PO');
  });

  it('is its own inverse over every printable character', () => {
    let all = '';
    for (let code = 32; code < 127; code++) all += String.fromCharCode(code);
    expect(rot47(rot47(all))).toBe(all);
    expect(transform(all, { ...base, cipher: 'rot47' })).toBe(rot47(all));
  });

  it('keeps spaces, line breaks and non-ASCII', () => {
    expect(rot47(' \n\té€😀')).toBe(' \n\té€😀');
  });
});
