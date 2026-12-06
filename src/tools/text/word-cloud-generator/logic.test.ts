// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { seededRandom } from '@/engines/css-effects';
import {
  boxInsideShape,
  buildSvg,
  cleanWord,
  countWords,
  escapeXml,
  fontSizes,
  insideShape,
  isStopWord,
  lowContrast,
  PALETTES,
  MAX_LIST_LINES,
  parseExclusions,
  pictureAlt,
  pictureSize,
  readList,
  rotationFor,
  sizeRange,
  wordTable,
  type CountOptions,
  type Placed,
} from './logic';
import { s } from './strings';

const text: CountOptions = {
  source: 'text',
  stopWords: true,
  numbers: true,
  minCount: 1,
  maxWords: 100,
  exclude: '',
};
const list: CountOptions = { ...text, source: 'list' };

const pairs = (result: ReturnType<typeof countWords>) =>
  result.words.map((entry) => [entry.word, entry.count]);

describe('countWords on text', () => {
  it('counts words, folds case and sorts by count then alphabetically', () => {
    const result = countWords('Garden garden GARDEN. Book, book; town!', {
      ...text,
      stopWords: false,
    });
    expect(pairs(result)).toEqual([
      ['garden', 3],
      ['book', 2],
      ['town', 1],
    ]);
    expect(result.total).toBe(6);
    expect(result.distinct).toBe(3);
  });

  it('leaves out common English words only when asked', () => {
    const sentence = 'The cat and the dog are in the garden';
    expect(pairs(countWords(sentence, text))).toEqual([
      ['cat', 1],
      ['dog', 1],
      ['garden', 1],
    ]);
    expect(countWords(sentence, { ...text, stopWords: false }).words[0]).toEqual({
      word: 'the',
      count: 3,
    });
  });

  it('leaves out a word of each grammatical class, in any case, and keeps content words', () => {
    // One word from each class the list is built from.
    const functionWords =
      'The I Her Ourselves Those Whose Were Having Doing Might Beneath Unless Once Few Such Not Very Just Now Only';
    expect(countWords(functionWords, text).words).toEqual([]);
    for (const word of ['THE', 'Having', 'shan’t', 'MUSTN’T', 'that’ll']) {
      expect(isStopWord(word.toLowerCase()), word).toBe(true);
    }
    // Words that are as often nouns, verbs or adjectives are counted.
    const content = 'own same further like past near well garden';
    expect(countWords(content, text).words.map((w) => w.word)).toEqual([
      'further',
      'garden',
      'like',
      'near',
      'own',
      'past',
      'same',
      'well',
    ]);
  });

  it('recognises contractions with straight or curly apostrophes as common words', () => {
    expect(isStopWord("don't")).toBe(true);
    expect(isStopWord('don’t')).toBe(true);
    expect(countWords('It’s fine, don’t worry', text).words.map((w) => w.word)).toEqual([
      'fine',
      'worry',
    ]);
  });

  it('leaves out numbers when asked', () => {
    const input = 'Room 101 on 3.5 floors, 2026 plans, 1,000 chairs';
    expect(countWords(input, text).words.map((w) => w.word)).toEqual([
      'chairs',
      'floors',
      'plans',
      'room',
    ]);
    expect(countWords(input, { ...text, numbers: false }).words.map((w) => w.word)).toContain(
      '101',
    );
  });

  it('splits scripts without spaces between words', () => {
    // Japanese and Thai have no spaces; the segmenter still finds the words.
    const japanese = countWords('私は猫が好きです。猫はかわいい。', { ...text, stopWords: false });
    expect(japanese.words.find((w) => w.word === '猫')?.count).toBe(2);
    const thai = countWords('ฉันรักแมว แมวน่ารัก', { ...text, stopWords: false });
    expect(thai.words.find((w) => w.word === 'แมว')?.count).toBe(2);
  });

  it('counts accented words as one word, however they were typed', () => {
    const result = countWords('Café café CAFÉ', { ...text, stopWords: false });
    expect(pairs(result)).toEqual([['café', 3]]);
  });

  it('keeps emoji out of the words and Greek and Cyrillic in', () => {
    const result = countWords('Ελλάδα 🙂 Москва москва', { ...text, stopWords: false });
    expect(pairs(result)).toEqual([
      ['москва', 2],
      ['ελλάδα', 1],
    ]);
  });

  it('applies the minimum count, the word limit and the person’s own exclusions', () => {
    const input = 'apple apple apple pear pear plum fig fig fig fig';
    expect(pairs(countWords(input, { ...text, minCount: 2 }))).toEqual([
      ['fig', 4],
      ['apple', 3],
      ['pear', 2],
    ]);
    const limited = countWords(input, { ...text, maxWords: 2 });
    expect(pairs(limited)).toEqual([
      ['fig', 4],
      ['apple', 3],
    ]);
    expect(limited.distinct).toBe(4);
    expect(pairs(countWords(input, { ...text, exclude: 'FIG, Pear  plum' }))).toEqual([
      ['apple', 3],
    ]);
  });

  it('handles words that are object property names', () => {
    const result = countWords('__proto__ constructor __proto__ toString', {
      ...text,
      stopWords: false,
    });
    expect(pairs(result)).toEqual([
      ['__proto__', 2],
      ['constructor', 1],
      ['tostring', 1],
    ]);
  });

  it('returns nothing for empty or wordless text', () => {
    expect(countWords('', text)).toEqual({ words: [], total: 0, distinct: 0 });
    expect(countWords('  \n…!? 🙂', text).words).toEqual([]);
  });

  it('counts a large text', () => {
    const big = 'river stone river light '.repeat(50_000);
    const result = countWords(big, text);
    expect(pairs(result)).toEqual([
      ['river', 100_000],
      ['light', 50_000],
      ['stone', 50_000],
    ]);
  });
});

describe('countWords on a list', () => {
  it('reads word and count pairs, with commas or tabs, and adds repeats', () => {
    const result = countWords('privacy, 12\nSpeed\t7\nprivacy,3\n\nNew York, NY, 2.5', list);
    expect(pairs(result)).toEqual([
      ['privacy', 15],
      ['Speed', 7],
      ['New York, NY', 2.5],
    ]);
    expect(result.total).toBe(24.5);
  });

  it('does not filter common words out of a list', () => {
    expect(pairs(countWords('the, 4', list))).toEqual([['the', 4]]);
  });

  it('says which line is wrong', () => {
    for (const bad of [
      'ok, 1\nnocount',
      'ok, 1\n, 3',
      'ok, 1\nword, -2',
      'ok, 1\nword, 0',
      'ok, 1\nword, 1e3',
    ]) {
      expect(() => countWords(bad, list)).toThrow(s.badListLine(2));
    }
  });

  it('refuses a list over the line limit', () => {
    expect(() => readList('a, 1\n'.repeat(MAX_LIST_LINES + 1))).toThrow(
      s.tooManyLines(MAX_LIST_LINES),
    );
  });

  it('strips bidi controls and other invisible characters from words', () => {
    const result = readList('‮evil‬, 2\nok‏, 1');
    expect([...result.values()].map((entry) => entry.word)).toEqual(['evil', 'ok']);
  });
});

describe('cleanWord and parseExclusions', () => {
  it('keeps joiners that words and emoji need', () => {
    expect(cleanWord('می‌خواهم')).toBe('می‌خواهم');
    expect(cleanWord('⁦x⁩\u0000')).toBe('x');
  });

  it('splits exclusions on commas, semicolons and spaces', () => {
    expect([...parseExclusions(' Foo,bar;  BAZ\n')]).toEqual(['foo', 'bar', 'baz']);
    expect(parseExclusions('').size).toBe(0);
  });
});

describe('fontSizes', () => {
  it('maps the range of counts onto the range of sizes', () => {
    expect(fontSizes([10, 5, 0], 'linear', 100, 10)).toEqual([100, 55, 10]);
    expect(fontSizes([100, 25, 0], 'sqrt', 100, 10)).toEqual([100, 55, 10]);
    expect(fontSizes([100, 10, 1], 'log', 100, 10)).toEqual([100, 55, 10]);
  });

  it('gives equal counts the largest size', () => {
    expect(fontSizes([3, 3], 'sqrt', 80, 12)).toEqual([80, 80]);
    expect(fontSizes([7], 'log', 80, 12)).toEqual([80]);
  });

  it('keeps the gap smallest with the logarithmic scale', () => {
    const counts = [1000, 10, 1];
    const middle = (scale: 'linear' | 'sqrt' | 'log') => fontSizes(counts, scale, 100, 10)[1] ?? 0;
    expect(middle('linear')).toBeLessThan(middle('sqrt'));
    expect(middle('sqrt')).toBeLessThan(middle('log'));
  });
});

describe('sizeRange and pictureSize', () => {
  it('scales the largest word with the shorter side', () => {
    expect(sizeRange(1200, 630, 16)).toEqual({ largest: 101, smallest: 17 });
    expect(sizeRange(800, 600, 5)).toEqual({ largest: 30, smallest: 10 });
  });

  it('reads the picture size option', () => {
    expect(pictureSize('1080x1350')).toEqual({ width: 1080, height: 1350 });
  });
});

describe('seededRandom and rotationFor', () => {
  it('repeats for a seed and stays in [0, 1)', () => {
    const a = seededRandom(123);
    const b = seededRandom(123);
    const values = Array.from({ length: 1000 }, () => a());
    expect(Array.from({ length: 1000 }, () => b())).toEqual(values);
    expect(values.every((value) => value >= 0 && value < 1)).toBe(true);
    expect(seededRandom(124)()).not.toBe(values[0]);
  });

  it('turns about a quarter of the words upright with "some"', () => {
    const random = seededRandom(9);
    const angles = Array.from({ length: 4000 }, () => rotationFor('some', random));
    const upright = angles.filter((angle) => angle === -90).length / angles.length;
    expect(upright).toBeGreaterThan(0.2);
    expect(upright).toBeLessThan(0.3);
    expect(rotationFor('none', random)).toBe(0);
  });
});

describe('lowContrast', () => {
  it('warns when a palette is hard to read on the background', () => {
    expect(lowContrast('chalk', '#ffffff')).toBe(true);
    expect(lowContrast('ink', '#111111')).toBe(true);
    expect(lowContrast('ocean', '#0b3954')).toBe(true);
  });

  it('passes every palette on the background it is meant for, and a transparent one', () => {
    for (const palette of Object.keys(PALETTES) as (keyof typeof PALETTES)[]) {
      const background = palette === 'chalk' ? '#111111' : '#ffffff';
      expect(lowContrast(palette, background), palette).toBe(false);
    }
    expect(lowContrast('chalk', null)).toBe(false);
  });
});

describe('shapes', () => {
  it('knows which points are inside each shape', () => {
    expect(insideShape('ellipse', 390, 0, 800, 600)).toBe(true);
    expect(insideShape('ellipse', 390, 200, 800, 600)).toBe(false);
    expect(insideShape('circle', 0, 299, 800, 600)).toBe(true);
    expect(insideShape('circle', 350, 0, 800, 600)).toBe(false);
    expect(insideShape('diamond', 200, 140, 800, 600)).toBe(true);
    expect(insideShape('diamond', 200, 160, 800, 600)).toBe(false);
    expect(insideShape('rectangle', 400, 300, 800, 600)).toBe(true);
  });

  it('checks whole boxes', () => {
    expect(boxInsideShape('ellipse', { x0: -100, y0: -20, x1: 100, y1: 20 }, 800, 600)).toBe(true);
    expect(boxInsideShape('ellipse', { x0: 300, y0: 150, x1: 390, y1: 200 }, 800, 600)).toBe(false);
  });
});

const placed: Placed[] = [
  {
    text: 'library',
    count: 9,
    x: 0,
    y: 10.123,
    size: 96,
    rotate: 0,
    color: '#0b3954',
    smaller: false,
  },
  {
    text: '<script>alert("x")</script>',
    count: 2,
    x: -50,
    y: 40,
    size: 20,
    rotate: -90,
    color: '#087e8b',
    smaller: true,
  },
  {
    text: "Tom & Jerry's ‮dlrow",
    count: 1,
    x: 60,
    y: -40,
    size: 16,
    rotate: 30,
    color: 'red;"',
    smaller: false,
  },
];

describe('buildSvg', () => {
  const svg = buildSvg(placed, {
    width: 800,
    height: 600,
    background: '#FFFFFF',
    font: 'serif',
    bold: true,
  });

  it('writes a standalone SVG of the picture size with a background', () => {
    expect(svg.startsWith('<svg xmlns="http://www.w3.org/2000/svg" width="800" height="600"')).toBe(
      true,
    );
    expect(svg).toContain('<rect width="800" height="600" fill="#ffffff"/>');
    expect(svg).toContain('translate(400 300)');
    expect(svg).toContain(
      '<text transform="translate(0 10.12)" font-size="96" fill="#0b3954">library</text>',
    );
    expect(svg).toContain('rotate(-90)');
  });

  it('escapes every word and drops bidi controls', () => {
    expect(svg).not.toContain('<script>');
    expect(svg).toContain('&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;');
    expect(svg).toContain('Tom &amp; Jerry&apos;s dlrow');
    expect(svg).not.toContain('‮');
  });

  it('uses only system font stacks and no external resource', () => {
    expect(svg).toContain('font-family="Georgia, Cambria, &apos;Times New Roman&apos;');
    expect(svg).not.toMatch(/@font-face|url\(|href=|<style|<image/);
  });

  it('refuses colors that are not plain hex', () => {
    expect(svg).not.toContain('red;');
    expect(svg).toContain('fill="#000000">Tom');
  });

  it('leaves the background out when it is transparent', () => {
    const clear = buildSvg(placed, {
      width: 10,
      height: 10,
      background: null,
      font: 'sans',
      bold: false,
    });
    expect(clear).not.toContain('<rect');
    expect(clear).toContain('font-weight="normal"');
  });

  it('parses as XML', () => {
    const parsed = new DOMParser().parseFromString(svg, 'image/svg+xml');
    expect(parsed.getElementsByTagName('parsererror')).toHaveLength(0);
    expect(parsed.getElementsByTagName('text')).toHaveLength(3);
    expect(parsed.getElementsByTagName('text')[1]?.textContent).toBe('<script>alert("x")</script>');
  });
});

describe('escapeXml', () => {
  it('removes characters XML does not allow', () => {
    expect(escapeXml('a\u0000b\u0008c￾d\uD800e')).toBe('abcde');
  });
});

describe('wordTable and pictureAlt', () => {
  it('lists every word with its count and whether it was drawn, and drawn smaller', () => {
    expect(
      wordTable(
        [
          { word: 'library', count: 9 },
          { word: '<script>alert("x")</script>', count: 2 },
          { word: 'tiny', count: 1.5 },
        ],
        placed,
      ),
    ).toEqual([
      ['library', '9', s.yes],
      ['<script>alert("x")</script>', '2', s.yesSmaller],
      ['tiny', '1.5', s.noDidNotFit],
    ]);
  });

  it('names the largest words', () => {
    expect(pictureAlt(placed)).toBe(
      `Word cloud of 3 words. The largest are library, <script>alert("x")</script>, Tom & Jerry's ‮dlrow.`,
    );
  });
});
