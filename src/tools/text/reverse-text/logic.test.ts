import { describe, expect, it } from 'vitest';
import { graphemes, reverseCharacters, reverseText, reverseWords } from './logic';
import type { Options } from './options';

const chars: Options = { mode: 'characters', scope: 'line' };
const charsWhole: Options = { mode: 'characters', scope: 'whole' };
const words: Options = { mode: 'words', scope: 'line' };
const wordsWhole: Options = { mode: 'words', scope: 'whole' };

describe('reverse characters', () => {
  it('matches known answers', () => {
    expect(reverseCharacters('hello')).toBe('olleh');
    expect(reverseCharacters('stressed')).toBe('desserts');
    expect(reverseCharacters('Hello, World!')).toBe('!dlroW ,olleH');
    expect(reverseCharacters('12345')).toBe('54321');
  });

  it('keeps grapheme clusters whole', () => {
    // A family emoji joined with ZWJ, a flag, a skin tone, a combining accent.
    expect(reverseCharacters('a👨‍👩‍👧b')).toBe('b👨‍👩‍👧a');
    expect(reverseCharacters('🇯🇵🇫🇷')).toBe('🇫🇷🇯🇵');
    expect(reverseCharacters('x👍🏽y')).toBe('y👍🏽x');
    expect(reverseCharacters('café!')).toBe('!éfac');
    expect(reverseCharacters('é')).toBe('é');
  });

  it('handles astral characters and non-Latin scripts', () => {
    expect(reverseCharacters('𝒜𝒷𝒸')).toBe('𝒸𝒷𝒜');
    expect(reverseCharacters('Привет')).toBe('тевирП');
    expect(reverseCharacters('日本語')).toBe('語本日');
  });

  it('falls back to code points without a segmenter', () => {
    expect(reverseCharacters('a😀b', false)).toBe('b😀a');
    expect(reverseCharacters('abc', false)).toBe('cba');
  });

  it('keeps CR LF together', () => {
    expect(graphemes('a\r\nb')).toEqual(['a', '\r\n', 'b']);
    expect(reverseCharacters('a\r\nb')).toBe('b\r\na');
  });

  it('is its own inverse', () => {
    const text = 'Zoë 👩🏾‍💻 went to 東京 🇯🇵 at 9:30.\r\nThen home.';
    expect(reverseCharacters(reverseCharacters(text))).toBe(text);
    expect(graphemes(text).join('')).toBe(text);
  });

  it('handles empty input', () => {
    expect(reverseCharacters('')).toBe('');
    expect(reverseText('', chars)).toBe('');
    expect(reverseText('', words)).toBe('');
  });
});

describe('reverse words', () => {
  it('reverses word order, keeping punctuation with its word', () => {
    expect(reverseWords('one two three')).toBe('three two one');
    expect(reverseWords('Hello, big world!')).toBe('world! big Hello,');
  });

  it('keeps whitespace in place', () => {
    expect(reverseWords('  a   b\tc ')).toBe('  c   b\ta ');
    expect(reverseWords('   ')).toBe('   ');
    expect(reverseWords('solo')).toBe('solo');
  });

  it('works with Unicode words', () => {
    expect(reverseWords('déjà vu 🦊 東京')).toBe('東京 🦊 vu déjà');
  });
});

describe('options', () => {
  const text = 'ab cd\nef gh';

  it('reverses each line in place', () => {
    expect(reverseText(text, chars)).toBe('dc ba\nhg fe');
    expect(reverseText(text, words)).toBe('cd ab\ngh ef');
  });

  it('reverses across the whole text', () => {
    expect(reverseText(text, charsWhole)).toBe('hg fe\ndc ba');
    expect(reverseText(text, wordsWhole)).toBe('gh ef\ncd ab');
  });

  it('keeps every kind of line break per line', () => {
    expect(reverseText('ab\r\ncd\ref', chars)).toBe('ba\r\ndc\rfe');
    expect(reverseText('ab\n\ncd\n', chars)).toBe('ba\n\ndc\n');
  });

  it('copes with very large input', () => {
    const big = 'abc 👍🏽 '.repeat(200_000);
    const start = performance.now();
    const out = reverseText(big, charsWhole);
    expect(performance.now() - start).toBeLessThan(5000);
    expect(out.length).toBe(big.length);
    expect(reverseText(out, charsWhole)).toBe(big);
  });
});
