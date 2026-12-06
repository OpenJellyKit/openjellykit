import { describe, expect, it } from 'vitest';
import { convertBase32, decodeBase32, encodeBase32, type Options } from './logic';

const ascii = (text: string) => new TextEncoder().encode(text);
const list = (bytes: Uint8Array) => Array.from(bytes);

// RFC 4648, section 10.
const VECTORS: [string, string, string][] = [
  ['', '', ''],
  ['f', 'MY======', 'CO======'],
  ['fo', 'MZXQ====', 'CPNG===='],
  ['foo', 'MZXW6===', 'CPNMU==='],
  ['foob', 'MZXW6YQ=', 'CPNMUOG='],
  ['fooba', 'MZXW6YTB', 'CPNMUOJ1'],
  ['foobar', 'MZXW6YTBOI======', 'CPNMUOJ1E8======'],
];

describe('RFC 4648 test vectors', () => {
  it.each(VECTORS)('%j', (plain, standard, hex) => {
    expect(encodeBase32(ascii(plain), 'standard')).toBe(standard);
    expect(encodeBase32(ascii(plain), 'hex')).toBe(hex);
    expect(list(decodeBase32(standard, 'standard'))).toEqual(list(ascii(plain)));
    expect(list(decodeBase32(hex, 'hex'))).toEqual(list(ascii(plain)));
  });

  it('drops padding when asked', () => {
    expect(encodeBase32(ascii('foobar'), 'standard', false)).toBe('MZXW6YTBOI');
  });
});

describe('decoding', () => {
  it('accepts lower case, spaces, dashes and missing padding, as in TOTP secrets', () => {
    // The well-known demo secret "12345678901234567890" from RFC 6238.
    const secret = 'gezd gnbv-gy3t qojq gezd gnbv gy3t qojq';
    expect(new TextDecoder().decode(decodeBase32(secret, 'standard'))).toBe('12345678901234567890');
    expect(list(decodeBase32('mzxw6', 'standard'))).toEqual(list(ascii('foo')));
  });

  it('refuses characters outside the alphabet, pointing to the other variant when it fits', () => {
    expect(() => decodeBase32('MZ!W', 'standard')).toThrow(
      '“!” is not part of the standard Base32 alphabet.',
    );
    expect(() => decodeBase32('CO0=====', 'standard')).toThrow(
      '“0” is not part of the standard Base32 alphabet, but it is in the extended hex one. Try switching the alphabet.',
    );
    expect(() => decodeBase32('MAW', 'hex')).toThrow(/“W” is not part of the extended hex/);
  });

  it('refuses padding in the middle and impossible lengths', () => {
    expect(() => decodeBase32('MY==MY==', 'standard')).toThrow(
      'Padding (=) may only appear at the end.',
    );
    expect(() => decodeBase32('M', 'standard')).toThrow(
      /single Base32 character cannot make a whole byte/,
    );
    expect(() => decodeBase32('MZXW6YTBO', 'standard')).toThrow(/9 Base32 characters/);
  });

  it('decodes nothing to nothing', () => {
    expect(decodeBase32('  ', 'standard').length).toBe(0);
  });
});

const base: Options = { mode: 'encode', variant: 'standard', padding: true, bytesAs: 'text' };
const run = (input: string, options: Partial<Options> = {}) =>
  convertBase32(input, { ...base, ...options });

describe('the tool', () => {
  it('round-trips Unicode text in both alphabets, padded or not', () => {
    const text = 'Grüße 😀 日本語 — ok';
    for (const variant of ['standard', 'hex'] as const) {
      for (const padding of [true, false]) {
        const encoded = run(text, { variant, padding }).output;
        expect(run(encoded, { mode: 'decode', variant })).toEqual({ output: text });
      }
    }
  });

  it('encodes hex bytes and shows decoded bytes as hex', () => {
    expect(run('66 6f 6f', { bytesAs: 'hex' }).output).toBe('MZXW6===');
    expect(run('MZXW6===', { mode: 'decode', bytesAs: 'hex' }).output).toBe('66 6f 6f');
    expect(() => run('xyz', { bytesAs: 'hex' })).toThrow('The input is not hex.');
  });

  it('falls back to hex when decoded bytes are not text', () => {
    const encoded = encodeBase32(Uint8Array.from([0xff, 0x00, 0x80]), 'standard');
    expect(run(encoded, { mode: 'decode' })).toEqual({
      output: 'ff 00 80',
      note: 'This decodes to 3 bytes that are not UTF-8 text, so they are shown as hex.',
    });
  });

  it('handles a large input', () => {
    const text = 'a'.repeat(1_000_000);
    const encoded = run(text).output;
    expect(encoded.length).toBe(1_600_000);
    expect(run(encoded, { mode: 'decode' }).output).toBe(text);
  });
});
