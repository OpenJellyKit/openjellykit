import { describe, expect, it } from 'vitest';
import { ToolError } from '@/lib/errors';
import { generateSlugs, slugify, truncateSlug } from './logic';
import type { Options } from './options';

const base: Options = { separator: 'hyphen', maxLength: 0, lowercase: true, asciiOnly: true };

describe('slugify', () => {
  it('makes ordinary titles into slugs', () => {
    expect(slugify('10 Tips for Writing Better Headlines', base)).toBe(
      '10-tips-for-writing-better-headlines',
    );
    expect(slugify('  Hello,   World!  ', base)).toBe('hello-world');
    expect(slugify('Why (and how) we moved -- fast', base)).toBe('why-and-how-we-moved-fast');
  });

  it('removes accents from Latin letters', () => {
    expect(slugify('Crème Brûlée', base)).toBe('creme-brulee');
    expect(slugify('Ångström São Paulo Łódź Kraków', base)).toBe('angstrom-sao-paulo-lodz-krakow');
    expect(slugify('Tiếng Việt', base)).toBe('tieng-viet');
    // Decomposed input (e + combining acute) gives the same result.
    expect(slugify('Café', base)).toBe('cafe');
  });

  it('spells out Latin letters that have no accent to remove', () => {
    expect(slugify('Straße', base)).toBe('strasse');
    expect(slugify('Smørrebrød & Æbleskiver', base)).toBe('smorrebrod-aebleskiver');
    expect(slugify('Þórður Œuvre Đorđe', base)).toBe('thordur-oeuvre-dorde');
    expect(slugify('İstanbul ılık', base)).toBe('istanbul-ilik');
  });

  it('folds compatibility forms such as ligatures and full-width letters', () => {
    expect(slugify('ﬁnal ｗｅｂ ²', base)).toBe('final-web-2');
  });

  it('joins contractions instead of splitting them', () => {
    expect(slugify("Don’t Stop Believin'", base)).toBe('dont-stop-believin');
  });

  it('uses underscores when asked', () => {
    expect(slugify('Annual Report 2026', { ...base, separator: 'underscore' })).toBe(
      'annual_report_2026',
    );
  });

  it('keeps capitals when lowercase is off', () => {
    expect(slugify('Annual Report', { ...base, lowercase: false })).toBe('Annual-Report');
  });

  it('drops other scripts and emoji in ASCII mode, keeps scripts otherwise', () => {
    expect(slugify('Привет мир 2026 🎉', base)).toBe('2026');
    expect(slugify('Привет Мир 🎉', { ...base, asciiOnly: false })).toBe('привет-мир');
    expect(slugify('東京 タワー', { ...base, asciiOnly: false })).toBe('東京-タワー');
    // Vowel signs belong to Devanagari words and are not stripped as accents.
    expect(slugify('नमस्ते दुनिया', { ...base, asciiOnly: false })).toBe('नमस्ते-दुनिया');
    // Accents on Latin letters are still removed.
    expect(slugify('Crème Ελλάδα', { ...base, asciiOnly: false })).toBe('creme-ελλάδα');
  });

  it('cuts at the maximum length on a word boundary', () => {
    const title = 'The quick brown fox jumps over the lazy dog';
    expect(slugify(title, { ...base, maxLength: 20 })).toBe('the-quick-brown-fox');
    expect(slugify(title, { ...base, maxLength: 19 })).toBe('the-quick-brown-fox');
    expect(slugify(title, { ...base, maxLength: 18 })).toBe('the-quick-brown');
    expect(slugify(title, { ...base, maxLength: 0 })).toBe(
      'the-quick-brown-fox-jumps-over-the-lazy-dog',
    );
  });

  it('gives empty output for empty, blank or punctuation-only lines', () => {
    expect(slugify('', base)).toBe('');
    expect(slugify('   \t', base)).toBe('');
    expect(slugify('!!! --- ???', base)).toBe('');
  });
});

describe('truncateSlug', () => {
  it('leaves short slugs alone', () => {
    expect(truncateSlug('abc-def', 7, '-')).toBe('abc-def');
    expect(truncateSlug('abc-def', 100, '-')).toBe('abc-def');
  });

  it('never ends on a separator', () => {
    expect(truncateSlug('abc-def', 4, '-')).toBe('abc');
    expect(truncateSlug('abc-def', 5, '-')).toBe('abc');
  });

  it('hard-cuts a single word longer than the limit', () => {
    expect(truncateSlug('supercalifragilistic', 5, '-')).toBe('super');
    expect(truncateSlug('abc', 1, '-')).toBe('a');
  });

  it('counts characters, not code units', () => {
    expect(truncateSlug('東京-タワー', 2, '-')).toBe('東京');
    expect(truncateSlug('𝒜𝒜𝒜-b', 3, '-')).toBe('𝒜𝒜𝒜');
  });
});

describe('generateSlugs', () => {
  it('makes one slug per line and keeps blank lines', () => {
    expect(generateSlugs('First Post\n\nSecond Post\r\nThird', base)).toBe(
      'first-post\n\nsecond-post\nthird',
    );
  });

  it('returns empty output for empty input', () => {
    expect(generateSlugs('', base)).toBe('');
  });

  it('explains when every letter was outside the Latin alphabet', () => {
    expect(() => generateSlugs('Привет мир\nΚαλημέρα', base)).toThrow(ToolError);
    expect(() => generateSlugs('Привет мир', base)).toThrow(
      'Nothing is left once letters outside the Latin alphabet are removed.',
    );
    expect(generateSlugs('Привет мир', { ...base, asciiOnly: false })).toBe('привет-мир');
  });

  it('does not complain about lines that are only punctuation', () => {
    expect(generateSlugs('---\n!!!', base)).toBe('\n');
  });

  it('handles a large list quickly', () => {
    const input = 'Crème Brûlée: A Beginner’s Guide\n'.repeat(100_000);
    const started = performance.now();
    const out = generateSlugs(input, { ...base, maxLength: 80 });
    expect(out.split('\n')[0]).toBe('creme-brulee-a-beginners-guide');
    expect(out.split('\n')).toHaveLength(100_001);
    expect(performance.now() - started).toBeLessThan(5000);
  });
});
