import { describe, expect, it } from 'vitest';
import { defaultValues } from '@/lib/fields';
import {
  coverRect,
  fileNameFor,
  fontFor,
  layoutCard,
  SIZES,
  STYLES,
  weakestContrast,
  wrapText,
  type LayoutInput,
  type Measure,
} from './logic';
import { fields, type Options } from './options';
import { s } from './strings';

/** Every character is half as wide as the font is tall, like a typical text face. */
const measure: Measure = (text, font) => {
  const px = Number(/(\d+(?:\.\d+)?)px/.exec(font)?.[1] ?? 0);
  return Array.from(text).length * px * 0.5;
};
const fixed = (perChar: number) => (text: string) => Array.from(text).length * perChar;

const base = defaultValues(fields) as Options;
const input = (patch: Partial<LayoutInput> = {}): LayoutInput => ({ ...base, ...patch });

describe('wrapText', () => {
  it('wraps greedily at spaces', () => {
    expect(wrapText('aaa bbb ccc dd', 7, fixed(1))).toEqual(['aaa bbb', 'ccc dd']);
    expect(wrapText('one', 10, fixed(1))).toEqual(['one']);
  });

  it('keeps line breaks, collapses blank lines and extra spaces', () => {
    expect(wrapText('a  b\n\n\nc\r\nd', 10, fixed(1))).toEqual(['a b', 'c', 'd']);
  });

  it('breaks a word wider than the line by code point, never splitting an emoji', () => {
    expect(wrapText('abcdefghij', 4, fixed(1))).toEqual(['abcd', 'efgh', 'ij']);
    expect(wrapText('😀😀😀😀😀', 2, fixed(1))).toEqual(['😀😀', '😀😀', '😀']);
    expect(wrapText('xx abcdefg yy', 3, fixed(1))).toEqual(['xx', 'abc', 'def', 'g', 'yy']);
  });

  it('returns nothing for empty or blank text', () => {
    expect(wrapText('', 10, fixed(1))).toEqual([]);
    expect(wrapText(' \n \n', 10, fixed(1))).toEqual([]);
  });
});

describe('layoutCard', () => {
  const square = SIZES.square;

  it('fits the default quote inside the margins without overflow', () => {
    const layout = layoutCard(square, input(), measure);
    expect(layout.overflow).toBe(false);
    expect(layout.lines.length).toBeGreaterThan(1);
    const last = layout.byline.at(-1);
    expect(last && last.y + layout.bylinePx * 1.3).toBeLessThanOrEqual(1080 - 97);
    expect(layout.lines[0]?.y).toBeGreaterThanOrEqual(97);
    for (const line of layout.lines) {
      expect(measure(line.text, layout.quoteFont)).toBeLessThanOrEqual(1080 - 2 * 97);
    }
  });

  it('centres a classic card and draws a mark above', () => {
    const layout = layoutCard(square, input({ style: 'classic' }), measure);
    expect(layout.lines.every((line) => line.x === 540)).toBe(true);
    expect(layout.mark).not.toBeNull();
    expect(layout.mark && layout.mark.y).toBeLessThan(layout.lines[0]?.y ?? 0);
    expect(layout.quoteFont).toContain('italic');
  });

  it('gives the modern style an accent bar beside the text, or none without marks', () => {
    const layout = layoutCard(square, input({ style: 'modern' }), measure);
    expect(layout.bar).not.toBeNull();
    expect(layout.mark).toBeNull();
    expect(layout.lines[0]?.x).toBeGreaterThan(layout.bar?.x ?? 0);
    expect(
      layoutCard(square, input({ style: 'modern', quoteMarks: false }), measure).bar,
    ).toBeNull();
  });

  it('wraps the typewriter quote in marks and capitalises the poster quote', () => {
    const typed = layoutCard(square, input({ style: 'typewriter', quote: 'Hi there' }), measure);
    expect(typed.lines.map((l) => l.text).join(' ')).toBe(s.wrapped('Hi there'));
    const poster = layoutCard(
      square,
      input({ style: 'poster', quote: 'Straße ist groß' }),
      measure,
    );
    expect(poster.lines.map((l) => l.text).join(' ')).toBe('STRASSE IST GROSS');
  });

  it('writes the byline from the author and the detail', () => {
    expect(layoutCard(square, input({ author: 'Ana', detail: '' }), measure).byline[0]?.text).toBe(
      s.byline('Ana', ''),
    );
    expect(
      layoutCard(square, input({ author: '', detail: 'Notes' }), measure).byline[0]?.text,
    ).toBe('— Notes');
    expect(layoutCard(square, input({ author: ' ', detail: ' ' }), measure).byline).toEqual([]);
  });

  it('makes a long quote smaller, and grows with the text size', () => {
    const short = layoutCard(square, input({ quote: 'Be kind.' }), measure);
    const long = layoutCard(square, input({ quote: 'word '.repeat(80) }), measure);
    expect(long.quotePx).toBeLessThan(short.quotePx);
    const bigger = layoutCard(square, input({ quote: 'Be kind.', textSize: 150 }), measure);
    expect(bigger.quotePx).toBeCloseTo(short.quotePx * 1.5);
  });

  it('reports overflow when even the smallest size does not fit', () => {
    const layout = layoutCard(SIZES.link, input({ quote: 'longer words '.repeat(150) }), measure);
    expect(layout.overflow).toBe(true);
    expect(layout.quotePx).toBeCloseTo(Math.max(12, 1200 * 0.022));
  });

  it('lays out every style at every size', () => {
    for (const size of Object.values(SIZES)) {
      for (const style of Object.keys(STYLES) as Options['style'][]) {
        const layout = layoutCard(size, input({ style }), measure);
        expect(layout.lines.length).toBeGreaterThan(0);
        expect(layout.overflow).toBe(false);
      }
    }
  });
});

describe('helpers', () => {
  it('covers the card with the image, centred', () => {
    expect(coverRect({ width: 2000, height: 1000 }, { width: 1080, height: 1080 })).toEqual({
      x: -540,
      y: 0,
      width: 2160,
      height: 1080,
    });
  });

  it('finds the weakest contrast against the background colors', () => {
    expect(weakestContrast('#ffffff', ['#000000'])).toBeCloseTo(21);
    expect(weakestContrast('#ffffff', ['#000000', '#ffffff'])).toBeCloseTo(1);
  });

  it('builds fonts and file names', () => {
    expect(fontFor('serif', 40.123, 700, true)).toBe(
      "italic 700 40.1px Georgia, 'Times New Roman', Times, serif",
    );
    expect(fileNameFor('story')).toBe('quote-card-1080x1920');
  });
});
