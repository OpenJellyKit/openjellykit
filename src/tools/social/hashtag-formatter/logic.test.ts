import { describe, expect, it } from 'vitest';
import { ToolError } from '@/lib/errors';
import { formatHashtags, hashtagBody, makeHashtags } from './logic';
import type { Options } from './options';
import { s } from './strings';

const base: Options = { letterCase: 'camel', order: 'input', maxCount: 0, separator: 'space' };
const tags = (input: string, options: Partial<Options> = {}) =>
  makeHashtags(input, { ...base, ...options }).tags;

describe('hashtagBody', () => {
  it('joins words in CamelCase, keeping the rest of each word as typed', () => {
    expect(hashtagBody('summer holiday', 'camel')).toBe('SummerHoliday');
    expect(hashtagBody('iPhone tips', 'camel')).toBe('IPhoneTips');
    expect(hashtagBody('NEW york', 'camel')).toBe('NEWYork');
  });

  it('lowercases or keeps case', () => {
    expect(hashtagBody('Summer Holiday', 'lower')).toBe('summerholiday');
    expect(hashtagBody('Summer holiday', 'keep')).toBe('Summerholiday');
  });

  it('drops apostrophes without splitting, splits on other punctuation', () => {
    expect(hashtagBody('don’t stop', 'camel')).toBe('DontStop');
    expect(hashtagBody("rock 'n' roll", 'camel')).toBe('RockNRoll');
    expect(hashtagBody('self-care', 'camel')).toBe('SelfCare');
    expect(hashtagBody('a.b/c', 'camel')).toBe('ABC');
  });

  it('keeps underscores, digits, accents and other scripts; drops emoji', () => {
    expect(hashtagBody('throwback_thursday 2024', 'camel')).toBe('Throwback_thursday2024');
    expect(hashtagBody('café crème', 'camel')).toBe('CaféCrème');
    expect(hashtagBody('café au lait', 'camel')).toBe('CaféAuLait');
    expect(hashtagBody('東京 旅行', 'camel')).toBe('東京旅行');
    expect(hashtagBody('привет мир', 'camel')).toBe('ПриветМир');
    expect(hashtagBody('sun ☀️ fun 🎉', 'camel')).toBe('SunFun');
    expect(hashtagBody('', 'camel')).toBe('');
  });
});

describe('makeHashtags', () => {
  it('splits on lines, commas, semicolons and hash signs', () => {
    expect(tags('a b\nc, d;e\r\nf #g #h i')).toEqual(['#AB', '#C', '#D', '#E', '#F', '#G', '#HI']);
  });

  it('removes duplicates ignoring case, keeping the first spelling', () => {
    const result = makeHashtags('Beach Life\nbeach life\n#BeachLife\nsun', base);
    expect(result.tags).toEqual(['#BeachLife', '#Sun']);
    expect(result.duplicates).toBe(2);
  });

  it('skips entries that are only numbers or symbols', () => {
    const result = makeHashtags('2025\n!!!\n🎉\nnew year 2025', base);
    expect(result.tags).toEqual(['#NewYear2025']);
    expect(result.numbersOnly).toBe(1);
  });

  it('limits the count from the start of the list, then sorts', () => {
    const result = makeHashtags('zeta\nalpha\nmike\nbravo', {
      ...base,
      maxCount: 3,
      order: 'alpha',
    });
    expect(result.tags).toEqual(['#Alpha', '#Mike', '#Zeta']);
    expect(result.overLimit).toBe(1);
  });

  it('treats 0 as no limit and the limit as inclusive', () => {
    expect(tags('a\nb\nc', { maxCount: 0 })).toHaveLength(3);
    expect(tags('a\nb\nc', { maxCount: 3 })).toHaveLength(3);
    expect(tags('a\nb\nc', { maxCount: 1 })).toEqual(['#A']);
  });

  it('sorts alphabetically ignoring case and accents, numbers naturally', () => {
    expect(tags('banana\nÉclair\napple\ntop10\ntop9', { order: 'alpha' })).toEqual([
      '#Apple',
      '#Banana',
      '#Éclair',
      '#Top9',
      '#Top10',
    ]);
  });

  it('sorts by length counting characters, not code units', () => {
    expect(tags('ccc\n𝒜𝒜\nb', { order: 'length', letterCase: 'keep' })).toEqual([
      '#b',
      '#𝒜𝒜',
      '#ccc',
    ]);
    expect(tags('abcd\n東京\nxyz', { order: 'length' })).toEqual(['#東京', '#Xyz', '#Abcd']);
  });

  it('refuses input with nothing usable', () => {
    expect(() => makeHashtags('  \n,,, 123', base)).toThrow(ToolError);
    expect(() => makeHashtags('###', base)).toThrow(s.noTags);
  });

  it('copes with a large list', () => {
    const input = Array.from({ length: 50_000 }, (_, i) => `tag number ${i}`).join('\n');
    const result = makeHashtags(input, { ...base, maxCount: 30 });
    expect(result.tags).toHaveLength(30);
    expect(result.overLimit).toBe(49_970);
  });

  it('is not confused by a key named like an object property', () => {
    expect(tags('__proto__\nconstructor\n__proto__')).toEqual(['#__proto__', '#Constructor']);
  });
});

describe('formatHashtags', () => {
  it('joins with spaces or new lines and summarises', () => {
    expect(formatHashtags('a\nb', base)).toEqual({
      output: '#A #B',
      notice: { tone: 'ok', text: '2 hashtags.' },
    });
    expect(formatHashtags('a\nb', { ...base, separator: 'line' }).output).toBe('#A\n#B');
  });

  it('reports duplicates, the limit and skipped entries', () => {
    const { notice } = formatHashtags('a\nA\nb\nc\n42', { ...base, maxCount: 1 });
    expect(notice.tone).toBe('warn');
    expect(notice.text).toBe(
      '1 hashtag. 1 duplicate removed; 2 over the limit left out; 1 skipped for having no letters (most platforms do not link number-only tags).',
    );
  });
});

describe('hostile and large input', () => {
  it('drops keycap, flag and joined emoji whole', () => {
    expect(tags('top 1️⃣ tips')).toEqual(['#Top1Tips']);
    expect(tags('\u{1F1EB}\u{1F1F7} paris')).toEqual(['#Paris']);
    expect(tags('family \u{1F468}‍\u{1F469}‍\u{1F467} time')).toEqual(['#FamilyTime']);
  });

  it('keeps letters of other scripts and their marks', () => {
    expect(tags('東京 旅行, नमस्ते दुनिया, مرحبا بالعالم')).toEqual([
      '#東京旅行',
      '#नमस्तेदुनिया',
      '#مرحبابالعالم',
    ]);
  });

  it('handles a huge list quickly', () => {
    const input = Array.from({ length: 50_000 }, (_, i) => `tag ${i} word`).join('\n');
    const started = performance.now();
    const result = makeHashtags(input, { ...base, maxCount: 30, order: 'alpha' });
    expect(performance.now() - started).toBeLessThan(2000);
    expect(result.tags).toHaveLength(30);
    expect(result.overLimit).toBe(49_970);
  });
});
