import { describe, expect, it } from 'vitest';
import type { Face, FontMetrics } from '@/engines/pdf-compose';
import {
  layoutText,
  LINE_HEIGHT,
  MIN_SHRINK,
  type TextFrame,
  type TextParagraph,
  type TextRun,
} from './index';

/** Every character half as wide as the size; '漢' is in no font. */
const metrics: FontMetrics = {
  faceFor: (character, style) =>
    character === '漢' ? null : style.bold ? 'sans-bold' : style.mono ? 'mono' : ('sans' as Face),
  widthOf: (text, _face, size) => [...text].length * size * 0.5,
};

const black = { rgb: [0, 0, 0] as const, alpha: 1 };

function run(text: string, extra: Partial<TextRun> = {}): TextRun {
  return {
    text,
    size: 10,
    bold: false,
    italic: false,
    mono: false,
    underline: false,
    strike: false,
    paint: black,
    baseline: 0,
    ...extra,
  };
}

function paragraph(runs: TextRun[], extra: Partial<TextParagraph> = {}): TextParagraph {
  return {
    runs,
    align: 'left',
    marginLeft: 0,
    indent: 0,
    bullet: null,
    lineSpacing: { lines: 1 },
    spaceBefore: { points: 0 },
    spaceAfter: { points: 0 },
    endSize: 10,
    ...extra,
  };
}

function frame(paragraphs: TextParagraph[], extra: Partial<TextFrame> = {}): TextFrame {
  return {
    paragraphs,
    insets: { left: 0, top: 0, right: 0, bottom: 0 },
    anchor: 'top',
    wrap: true,
    fontScale: 1,
    spacingReduction: 0,
    rotation: 0,
    ...extra,
  };
}

const lines = (pieces: { y: number; text: string }[]) => {
  const byLine = new Map<number, string>();
  for (const piece of pieces) byLine.set(piece.y, (byLine.get(piece.y) ?? '') + piece.text);
  return [...byLine.values()];
};

describe('layoutText', () => {
  it('wraps at spaces, drops the space at the break, and places baselines one line apart', () => {
    // 5 points a character: "alpha beta" is 50 points, the box 60.
    const result = layoutText(frame([paragraph([run('alpha beta gamma')])]), 60, 500, metrics);
    expect(lines(result.pieces)).toEqual(['alpha beta', 'gamma']);
    const ys = [...new Set(result.pieces.map((piece) => piece.y))];
    expect(ys[1]! - ys[0]!).toBeCloseTo(LINE_HEIGHT * 10);
    expect(ys[0]).toBeCloseTo(9.05);
    expect(result.contentHeight).toBeCloseTo(24);
  });

  it('splits a word wider than the line between characters, Unicode included', () => {
    const result = layoutText(frame([paragraph([run('ÄÖÜäöü😀😀')])]), 20, 500, metrics);
    expect(lines(result.pieces)).toEqual(['ÄÖÜä', 'öü😀😀']);
  });

  it('keeps explicit line breaks, and lays out an empty paragraph as one line', () => {
    const result = layoutText(
      frame([paragraph([run('a\nb')]), paragraph([]), paragraph([run('c')])]),
      100,
      500,
      metrics,
    );
    expect(lines(result.pieces)).toEqual(['a', 'b', 'c']);
    expect(result.contentHeight).toBeCloseTo(4 * LINE_HEIGHT * 10);
  });

  it('aligns lines left, centre, right and justified', () => {
    const at = (align: TextParagraph['align']) =>
      layoutText(frame([paragraph([run('ab cd ef')], { align })]), 50, 500, metrics).pieces.map(
        (piece) => piece.x,
      );
    expect(at('left')[0]).toBe(0);
    expect(at('center')[0]).toBeCloseTo((50 - 40) / 2);
    expect(at('right')[0]).toBeCloseTo(10);
    // "ab cd" then "ef": the first line stretches to the box, the last does not.
    const justified = layoutText(
      frame([paragraph([run('ab cd ef')], { align: 'justify' })]),
      30,
      500,
      metrics,
    ).pieces;
    const first = justified.filter((piece) => piece.y === justified[0]?.y);
    expect(first[first.length - 1]!.x + first[first.length - 1]!.width).toBeCloseTo(30);
  });

  it('hangs a bullet in the indent and starts the text at the margin', () => {
    const bulleted = paragraph([run('item text here')], {
      marginLeft: 20,
      indent: -20,
      bullet: { text: '•', paint: black, size: 10, bold: false },
    });
    const result = layoutText(
      frame([bulleted], { insets: { left: 4, top: 0, right: 0, bottom: 0 } }),
      100,
      500,
      metrics,
    );
    expect(result.pieces[0]).toMatchObject({ text: '•', x: 4 });
    expect(result.pieces[1]).toMatchObject({ x: 24 });
    const wrapped = layoutText(frame([bulleted]), 70, 500, metrics);
    expect(lines(wrapped.pieces)).toEqual(['•item text', 'here']);
    expect(wrapped.pieces.find((piece) => piece.text === 'here')?.x).toBe(20);
  });

  it('anchors text to the middle and bottom of the box, inside its insets', () => {
    const insets = { left: 0, top: 10, right: 0, bottom: 20 };
    const one = (anchor: TextFrame['anchor']) =>
      layoutText(frame([paragraph([run('x')])], { anchor, insets }), 100, 100, metrics).pieces[0]!
        .y;
    expect(one('top')).toBeCloseTo(10 + 9.05);
    expect(one('middle')).toBeCloseTo(10 + (70 - 12) / 2 + 9.05);
    expect(one('bottom')).toBeCloseTo(80 - 12 + 9.05);
  });

  it('applies the autofit font scale and line spacing reduction', () => {
    const result = layoutText(
      frame([paragraph([run('a')], { lineSpacing: { lines: 1.5 } }), paragraph([run('b')])], {
        fontScale: 0.5,
        spacingReduction: 0.2,
      }),
      100,
      500,
      metrics,
    );
    expect(result.pieces[0]?.size).toBe(5);
    expect(result.scale).toBe(0.5);
    expect(result.contentHeight).toBeCloseTo(LINE_HEIGHT * 5 * 1.5 * 0.8 + LINE_HEIGHT * 5 * 0.8);
  });

  it('shrinks text that overflows its box until it fits, but not below the floor', () => {
    const long = frame([paragraph([run('one two three four five six seven eight nine ten')])]);
    const fitted = layoutText(long, 60, 30, metrics);
    expect(fitted.scale).toBeLessThan(1);
    expect(fitted.scale).toBeGreaterThanOrEqual(MIN_SHRINK);
    expect(fitted.contentHeight).toBeLessThanOrEqual(30.5);
    const hopeless = layoutText(long, 10, 2, metrics);
    expect(hopeless.scale).toBe(MIN_SHRINK);
    // Text that does not wrap is never shrunk.
    expect(layoutText({ ...long, wrap: false }, 10, 2, metrics).scale).toBe(1);
  });

  it('applies paragraph spacing before (not on the first paragraph) and after (not on the last)', () => {
    const spaced = { spaceBefore: { points: 6 }, spaceAfter: { lines: 0.5 } };
    const result = layoutText(
      frame([paragraph([run('a')], spaced), paragraph([run('b')], spaced)]),
      100,
      500,
      metrics,
    );
    expect(result.contentHeight).toBeCloseTo(12 + 6 + 6 + 12);
  });

  it('reports characters no font has, and leaves them out', () => {
    const result = layoutText(frame([paragraph([run('a漢b')])]), 100, 500, metrics);
    expect(result.missing).toEqual(['漢']);
    expect(lines(result.pieces)).toEqual(['ab']);
  });

  it('draws superscript smaller and raised, and merges like pieces into words', () => {
    const result = layoutText(
      frame([paragraph([run('E=mc'), run('2', { baseline: 0.3 })])]),
      100,
      500,
      metrics,
    );
    expect(result.pieces).toHaveLength(2);
    expect(result.pieces[0]?.text).toBe('E=mc');
    expect(result.pieces[1]?.size).toBeCloseTo(6.7);
    expect(result.pieces[1]!.y).toBeLessThan(result.pieces[0]!.y);
  });

  it('handles empty frames and huge text without trouble', () => {
    expect(layoutText(frame([]), 100, 100, metrics).pieces).toEqual([]);
    const big = layoutText(
      frame([paragraph([run('word '.repeat(20_000))])]),
      400,
      Number.POSITIVE_INFINITY,
      metrics,
    );
    expect(big.pieces.length).toBeGreaterThan(100);
  });
});
