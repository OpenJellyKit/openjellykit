import { describe, expect, it } from 'vitest';
import { ToolError } from '@/lib/errors';
import { convert, decode, encode } from './logic';
import type { UrlCodecOptions } from './options';

const encodeAs = (scope: UrlCodecOptions['scope']): UrlCodecOptions => ({
  mode: 'encode',
  scope,
  plusAsSpace: false,
});
const decodeWith = (plusAsSpace: boolean): UrlCodecOptions => ({
  mode: 'decode',
  scope: 'component',
  plusAsSpace,
});

const SAMPLES = [
  'Café & crème brûlée? 50% off / today only ✓',
  "a+b=c; d,e/f?g:h@i&j=k$l#m !'()*~-._",
  '日本語のテキスト',
  '👋🏽 family: 👨‍👩‍👧',
  '',
  ' ',
];

describe('encode', () => {
  it('matches the browser’s own encoders', () => {
    for (const text of SAMPLES) {
      expect(encode(text, 'component')).toBe(encodeURIComponent(text));
      expect(encode(text, 'uri')).toBe(encodeURI(text));
    }
  });

  it('writes form encoding exactly as URLSearchParams does', () => {
    for (const text of SAMPLES) {
      expect(encode(text, 'form')).toBe(new URLSearchParams({ x: text }).toString().slice(2));
    }
    expect(encode("it's (fun) ~ok!", 'form')).toBe('it%27s+%28fun%29+%7Eok%21');
  });

  it('knows the answers by hand', () => {
    expect(encode('a b&c/d', 'component')).toBe('a%20b%26c%2Fd');
    expect(encode('a b&c/d', 'uri')).toBe('a%20b&c/d');
    expect(encode('é', 'component')).toBe('%C3%A9');
    expect(encode('😀', 'component')).toBe('%F0%9F%98%80');
  });

  it('refuses half of a surrogate pair, naming where it is', () => {
    expect(() => encode('ab\uD83D', 'component')).toThrow(ToolError);
    expect(() => encode('ab\uD83Dc', 'uri')).toThrow(
      'The text has half of an emoji or other paired character at position 3, which cannot be encoded.',
    );
    expect(() => encode('😀\uDE00', 'form')).toThrow('at position 2,');
  });

  it('copes with a large input', () => {
    const big = 'a b/ü'.repeat(200_000);
    expect(encode(big, 'component').length).toBe(200_000 * 14);
  });
});

describe('decode', () => {
  it('reverses every encoder', () => {
    for (const text of SAMPLES) {
      expect(decode(encodeURIComponent(text), false)).toEqual({ text, malformed: [] });
      expect(decode(encode(text, 'form'), true).text).toBe(text);
    }
  });

  it('agrees with decodeURIComponent on well-formed input', () => {
    const encoded = '%E2%82%AC%20100%2C%20%f0%9f%98%80%20mixed%41case';
    expect(decode(encoded, false).text).toBe(decodeURIComponent(encoded));
  });

  it('treats + as a space only when asked', () => {
    expect(decode('a+b%2Bc', false).text).toBe('a+b+c');
    expect(decode('a+b%2Bc', true).text).toBe('a b+c');
  });

  it('keeps and reports what is not a valid sequence', () => {
    expect(decode('100% sure %zz %4', false)).toEqual({
      text: '100% sure %zz %4',
      malformed: [
        { index: 3, sequence: '% s' },
        { index: 10, sequence: '%zz' },
        { index: 14, sequence: '%4' },
      ],
    });
  });

  it('keeps bytes that are not UTF-8, and decodes the good ones around them', () => {
    expect(decode('%FFok%C3%A9%E2%82', false)).toEqual({
      text: '%FFoké%E2%82',
      malformed: [
        { index: 0, sequence: '%FF' },
        { index: 11, sequence: '%E2' },
        { index: 14, sequence: '%82' },
      ],
    });
    // Overlong forms and encoded surrogates are not UTF-8 either.
    expect(decode('%C0%AF%ED%A0%80', false).malformed).toHaveLength(5);
    expect(decode('%F4%90%80%80', false).malformed).toHaveLength(4);
    expect(decode('%F4%8F%BF%BF', false).text).toBe('\u{10FFFF}');
  });
});

describe('convert', () => {
  it('says which reserved characters the choice affects', () => {
    expect(convert('a/b?c=d', encodeAs('component'))).toEqual({
      output: 'a%2Fb%3Fc%3Dd',
      note: 'Encoded as a component, so / ? = are escaped as well. Choose Full URI to keep them, as encodeURI does.',
    });
    expect(convert('a/b?c=d', encodeAs('uri')).note).toBe(
      'Encoded as a full URI, so / ? = stay as they are. Choose Component to escape them inside a query value or path segment.',
    );
    expect(convert('plain text', encodeAs('component'))).toEqual({ output: 'plain%20text' });
    expect(convert('a/b', encodeAs('form'))).toEqual({ output: 'a%2Fb' });
  });

  it('reports malformed input when decoding, by character position', () => {
    expect(convert('👋%zz', decodeWith(false))).toEqual({
      output: '👋%zz',
      note: '%zz at character 2 is not a valid encoded sequence, so it was left as it was.',
    });
    expect(convert('%FF%FE ok', decodeWith(false)).note).toBe(
      '2 sequences are not valid encodings and were left as they were. The first is %FF at character 1.',
    );
    expect(convert('caf%C3%A9', decodeWith(false))).toEqual({ output: 'café' });
  });
});
