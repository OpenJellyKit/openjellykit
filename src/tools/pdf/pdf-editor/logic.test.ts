import { crc32, deflateSync } from 'node:zlib';
import {
  decodePDFRawStream,
  degrees,
  PDFArray,
  PDFDict,
  PDFDocument,
  PDFName,
  PDFRawStream,
  StandardFonts,
  type PDFPage,
} from 'pdf-lib';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import type { Mark, Size } from '@/engines/page-marks';
import type { RasterText } from '@/engines/pdf-stamp';
import { ToolError } from '@/lib/errors';
import { defaultValues } from '@/lib/fields';
import {
  arrowHead,
  canRedo,
  canUndo,
  checkDrawings,
  cleanText,
  commit,
  countByPage,
  discard,
  displayMatrix,
  draftBox,
  draftDefault,
  draftInk,
  draftSegment,
  draftText,
  drawingOf,
  drawPages,
  editedName,
  editPdf,
  FIT_WIDEST,
  fitText,
  HIGHLIGHT_OPACITY,
  HIGHLIGHTS,
  inkSteps,
  kindFor,
  labelAll,
  layoutText,
  LINE_HEIGHT,
  measureWith,
  minTextWidth,
  MOST_EDITS,
  MOST_INK_POINTS,
  MOST_TEXT,
  MOST_UNDO,
  pathData,
  rasterizeRuns,
  readFontTable,
  redo,
  restyle,
  snapEnd,
  splitRuns,
  stageWidth,
  startHistory,
  stepZoom,
  styleOf,
  summarize,
  TEXT_PAD,
  textAt,
  undo,
  withMark,
  withText,
  zoomPercent,
  type Annotation,
  type FontTable,
  type Glyphs,
  type Ink,
  type Measure,
  type Outline,
  type PageDrawing,
  type Primitive,
  type Segment,
  type Shape,
  type TextNote,
} from './logic';
import { fields, type Options } from './options';

// The page engine asks the reader about encrypted files only; nothing here is encrypted.
vi.mock('@/lib/vendor/pdfjs', () => ({ openPdf: vi.fn() }));

const PAGE: Size = { width: 600, height: 800 };
const options: Options = defaultValues(fields);

let table: FontTable;
let measure: Measure;
beforeAll(async () => {
  table = await readFontTable();
  // What the standard fonts cannot write is taken to be one text size wide a character.
  measure = measureWith(table, (text, _face, _bold, size) => [...text].length * size);
});

const text = (over: Partial<TextNote> = {}): TextNote => ({
  id: 't',
  page: 1,
  kind: 'text',
  text: 'hello',
  face: 'mono',
  size: 10,
  bold: false,
  color: '#111111',
  auto: true,
  mark: { x: 0.1, y: 0.1, width: 0.1, height: 0.02 },
  ...over,
});

const shapes = (items: Primitive[]) => items.filter((item): item is Shape => item.type === 'path');
const glyphs = (items: Primitive[]) => items.filter((item): item is Glyphs => item.type === 'text');

/* ------------------------------------------------------------------------ */

describe('readFontTable', () => {
  it('holds the published advances of the standard fonts', () => {
    // Adobe's font metrics for the 14 standard fonts, in thousandths of the text size.
    expect(table.sans.widths.A).toBeCloseTo(0.667, 6);
    expect(table.sans.widths[' ']).toBeCloseTo(0.278, 6);
    expect(table['sans-bold'].widths.A).toBeCloseTo(0.722, 6);
    expect(table.serif.widths.A).toBeCloseTo(0.722, 6);
    expect(table['serif-bold'].widths.a).toBeCloseTo(0.5, 6);
    expect(table.sans.widths['€']).toBeCloseTo(0.556, 6);
  });

  it('gives every character of a fixed-pitch font the same advance', () => {
    for (const key of ['mono', 'mono-bold'] as const) {
      const widths = Object.values(table[key].widths);
      expect(widths.length).toBeGreaterThan(200);
      expect(new Set(widths)).toEqual(new Set([0.6]));
    }
  });

  it('lists only what the fonts can write', () => {
    for (const char of ['é', 'ß', 'Ÿ', '“', '—', '™', '~']) {
      expect(Object.hasOwn(table.sans.widths, char), char).toBe(true);
    }
    for (const char of ['✓', 'ж', '中', '\u0080', '\u009f', '\n', 'Ω']) {
      expect(Object.hasOwn(table.sans.widths, char), char).toBe(false);
    }
  });
});

describe('measureWith', () => {
  it('adds up advances at the text size', () => {
    // H 722, e 556, l 222, l 222, o 556.
    expect(measure.font('Hello', 'sans', false, 10)).toBeCloseTo(22.78, 6);
    expect(measure.font('Hello', 'sans', true, 10)).toBeCloseTo(
      (0.722 + 0.556 + 0.278 + 0.278 + 0.611) * 10,
      6,
    );
    expect(measure.font('', 'serif', false, 12)).toBe(0);
  });

  it('says which characters are standard and hands the rest to the device', () => {
    expect(measure.standard('a')).toBe(true);
    expect(measure.standard('✓')).toBe(false);
    // An inherited name is not a character.
    expect(measure.standard('constructor')).toBe(false);
    expect(measure.device('✓✓', 'sans', false, 8)).toBe(16);
  });
});

describe('cleanText', () => {
  it('makes every line break a plain one and drops control characters', () => {
    expect(cleanText('a\r\nb\rc\u2028d\u2029e\u0085f')).toBe('a\nb\nc\nd\ne\nf');
    expect(cleanText('a\tb')).toBe('a    b');
    expect(cleanText('a\u0000b\u0007c\u009fd\u007f')).toBe('abcd');
  });

  it('composes characters', () => {
    expect(cleanText('e\u0301')).toBe('é');
  });
});

describe('splitRuns', () => {
  it('keeps Western text whole and sets other characters apart', () => {
    expect(splitRuns('naïve café — “ok” €5', measure)).toEqual([
      { text: 'naïve café — “ok” €5', drawn: 'font' },
    ]);
    expect(splitRuns('done ✓ next', measure)).toEqual([
      { text: 'done ', drawn: 'font' },
      { text: '✓', drawn: 'image' },
      { text: ' next', drawn: 'font' },
    ]);
    expect(splitRuns('', measure)).toEqual([]);
  });

  it('keeps emoji, astral characters and marks with their letters in one run', () => {
    expect(splitRuns('a😀𝒳b', measure)).toEqual([
      { text: 'a', drawn: 'font' },
      { text: '😀𝒳', drawn: 'image' },
      { text: 'b', drawn: 'font' },
    ]);
    // A letter the fonts have, with a mark they cannot add: the pair goes together.
    expect(splitRuns('ab\u0336c', measure)).toEqual([
      { text: 'a', drawn: 'font' },
      { text: 'b\u0336', drawn: 'image' },
      { text: 'c', drawn: 'font' },
    ]);
  });

  it('hands a right-to-left line over whole, so the browser orders it', () => {
    expect(splitRuns('abc שלום 123', measure)).toEqual([{ text: 'abc שלום 123', drawn: 'image' }]);
  });
});

describe('layoutText', () => {
  // Courier at 10 points: every character is 6 points wide. 66 points of room hold 10 of them.
  const lay = (words: string, room = 66) => layoutText(text({ text: words }), room, measure);
  const lines = (words: string, room?: number) =>
    lay(words, room).lines.map((line) => line.runs.map((run) => run.text).join(''));

  it('wraps at spaces and drops the space at a wrap', () => {
    expect(lines('hello world foo')).toEqual(['hello', 'world foo']);
    expect(lines('aaaaa bbbbbb')).toEqual(['aaaaa', 'bbbbbb']);
    expect(lines('aaaaa     bbbbbb   ')).toEqual(['aaaaa', 'bbbbbb']);
    // Exactly ten characters fit; eleven do not.
    expect(lines('aaaa bbbbb')).toEqual(['aaaa bbbbb']);
    expect(lines('aaaa bbbbbb')).toEqual(['aaaa', 'bbbbbb']);
  });

  it('keeps spaces inside a line and an indent at the start of a paragraph', () => {
    expect(lines('ab  cd')).toEqual(['ab  cd']);
    expect(lines('  hi\n  yo')).toEqual(['  hi', '  yo']);
  });

  it('cuts a word wider than the box by characters', () => {
    expect(lines('abcdefghijklmnopqrstuvwxyz')).toEqual(['abcdefghij', 'klmnopqrst', 'uvwxyz']);
    expect(lines('ab abcdefghijkl cd')).toEqual(['ab', 'abcdefghij', 'kl cd']);
    // A box too narrow for one character still takes one a line, and ends.
    expect(lines('abc', 1)).toEqual(['a', 'b', 'c']);
  });

  it('never cuts an emoji or an accent in two', () => {
    const cut = lay('😀😀😀😀😀😀😀', 6 + 30).lines.map((line) => line.runs[0]!.text);
    expect(cut).toEqual(['😀😀😀', '😀😀😀', '😀']);
  });

  it('gives each line break a line, empty ones included', () => {
    const laid = lay('a\n\nb');
    expect(laid.lines.map((line) => line.runs.length)).toEqual([1, 0, 1]);
    expect(lay('').lines).toHaveLength(1);
    expect(lay('   ').lines.map((line) => line.width)).toEqual([0]);
    expect(lay('\n').lines).toHaveLength(2);
  });

  it('places lines and runs from the top left of the box', () => {
    const laid = lay('hello world foo');
    expect(laid.height).toBeCloseTo(2 * TEXT_PAD.y + 2 * 10 * LINE_HEIGHT, 9);
    expect(laid.width).toBeCloseTo(2 * TEXT_PAD.x + 9 * 6, 9);
    expect(laid.lines[0]!.baseline).toBeCloseTo(TEXT_PAD.y + 8.7, 9);
    expect(laid.lines[1]!.baseline).toBeCloseTo(TEXT_PAD.y + 12 + 8.7, 9);
    expect(laid.lines[1]!.runs).toEqual([
      { text: 'world foo', x: TEXT_PAD.x, width: expect.closeTo(54, 9), drawn: 'font' },
    ]);
  });

  it('sets a run the fonts cannot write after the text before it, at the device width', () => {
    const [line] = lay('ok ✓ go', 200).lines;
    expect(line!.runs).toEqual([
      { text: 'ok ', x: 3, width: expect.closeTo(18, 9), drawn: 'font' },
      { text: '✓', x: expect.closeTo(21, 9), width: 10, drawn: 'image' },
      { text: ' go', x: expect.closeTo(31, 9), width: expect.closeTo(18, 9), drawn: 'font' },
    ]);
  });

  it('measures proportional and bold faces with their own figures', () => {
    const plain = layoutText(text({ face: 'sans', text: 'Hello' }), 500, measure);
    const bold = layoutText(text({ face: 'sans', text: 'Hello', bold: true }), 500, measure);
    expect(plain.lines[0]!.width).toBeCloseTo(22.78, 6);
    expect(bold.lines[0]!.width).toBeCloseTo(24.45, 6);
    expect(plain.lines[0]!.baseline).toBeCloseTo(TEXT_PAD.y + 9.5, 9);
  });

  it('no line is ever wider than the box, whatever is typed', () => {
    const words = 'The quick brown fox — “jumps” over 12 lazy dogs; naïve façade, x'.repeat(8);
    for (const face of ['sans', 'serif', 'mono'] as const) {
      for (const room of [40, 97, 250]) {
        const laid = layoutText(text({ face, size: 11, text: words }), room, measure);
        for (const line of laid.lines) expect(line.width).toBeLessThanOrEqual(room - 6 + 1e-6);
        // Every character is still there, in order; only spaces at the wraps are gone.
        expect(
          laid.lines
            .map((line) => line.runs.map((run) => run.text).join(''))
            .join('')
            .replaceAll(' ', ''),
        ).toBe(words.replaceAll(' ', ''));
      }
    }
  });

  it('lays out the longest text a box may hold without delay', () => {
    const started = performance.now();
    const laid = layoutText(text({ text: 'word '.repeat(MOST_TEXT / 5) }), 300, measure);
    expect(laid.lines.length).toBeGreaterThan(100);
    expect(performance.now() - started).toBeLessThan(2000);
  });
});

describe('fitText', () => {
  it('makes an automatic box as wide as its text and as tall as its lines', () => {
    const fitted = fitText(text(), PAGE, measure);
    expect(fitted.mark.x).toBe(0.1);
    expect(fitted.mark.width).toBeCloseTo((6 + 30) / 600, 9);
    expect(fitted.mark.height).toBeCloseTo((4 + 12) / 800, 9);
  });

  it('never makes a box narrower than one letter, even when empty', () => {
    const fitted = fitText(text({ text: '' }), PAGE, measure);
    expect(fitted.mark.width).toBeCloseTo(minTextWidth(10) / 600, 9);
    expect(fitted.mark.height).toBeCloseTo(16 / 800, 9);
  });

  it('wraps an automatic box at the edge of the page', () => {
    const fitted = fitText(
      text({ text: 'hello world', mark: { x: 0.9, y: 0.1, width: 0.01, height: 0.01 } }),
      PAGE,
      measure,
    );
    // 60 points to the edge: 54 inside the padding, nine characters a line.
    expect(fitted.mark.x + fitted.mark.width).toBeLessThanOrEqual(1 + 1e-9);
    expect(fitted.mark.height).toBeCloseTo((4 + 2 * 12) / 800, 9);
  });

  it('keeps a box whose width was set at that width', () => {
    const fitted = fitText(
      text({
        auto: false,
        text: 'hello world foo',
        mark: { x: 0.1, y: 0.1, width: 66 / 600, height: 0.5 },
      }),
      PAGE,
      measure,
    );
    expect(fitted.mark.width).toBeCloseTo(66 / 600, 9);
    expect(fitted.mark.height).toBeCloseTo((4 + 2 * 12) / 800, 9);
  });

  it('moves a box that would hang off the page back onto it', () => {
    const low = fitText(
      text({ mark: { x: 0.5, y: 0.995, width: 0.1, height: 0.02 } }),
      PAGE,
      measure,
    );
    expect(low.mark.y + low.mark.height).toBeCloseTo(1, 9);
    const far = fitText(text({ mark: { x: 1.4, y: -3, width: 0.1, height: 0.02 } }), PAGE, measure);
    expect(far.mark.x).toBeCloseTo(1 - 16 / 600, 9);
    expect(far.mark.y).toBe(0);
  });

  it('refuses a page with no size and a position that is not a number', () => {
    expect(() => fitText(text(), { width: 0, height: 800 }, measure)).toThrow(ToolError);
    expect(() =>
      fitText(text({ mark: { x: NaN, y: 0, width: 0.1, height: 0.1 } }), PAGE, measure),
    ).toThrow('could not be drawn');
  });
});

/* ------------------------------------------------------------------------ */

describe('pathData and inkSteps', () => {
  it('writes steps as SVG path data, rounded', () => {
    expect(
      pathData([['M', 1.234567, 2], ['L', -0.001, 3.999], ['C', 1, 2, 3, 4, 5, 6.006], ['Z']]),
    ).toBe('M 1.23 2 L 0 4 C 1 2 3 4 5 6.01 Z');
    expect(pathData([])).toBe('');
  });

  it('draws nothing for no points, a dot for one and a straight line for two', () => {
    expect(inkSteps([])).toEqual([]);
    expect(pathData(inkSteps([{ x: 5, y: 6 }]))).toBe('M 5 6 L 5.01 6');
    expect(
      pathData(
        inkSteps([
          { x: 0, y: 0 },
          { x: 10, y: 4 },
        ]),
      ),
    ).toBe('M 0 0 L 10 4');
  });

  it('rounds each corner with a curve between the midpoints of its sides', () => {
    const steps = inkSteps([
      { x: 0, y: 0 },
      { x: 10, y: 0 },
      { x: 10, y: 10 },
    ]);
    // From (5, 0) round the corner (10, 0) to (10, 5), as a cubic with the same shape.
    expect(pathData(steps, 4)).toBe('M 0 0 L 5 0 C 8.3333 0 10 1.6667 10 5 L 10 10');
    // The curve starts and ends where the straight parts meet it, so the line has no kink.
    const curve = steps[2]!;
    expect(curve[0]).toBe('C');
    expect(curve.slice(5)).toEqual([10, 5]);
  });
});

describe('drawingOf', () => {
  const mark: Mark = { x: 0.1, y: 0.1, width: 0.5, height: 0.25 };

  it('fills a highlight over its box, see-through, darkening what is under it', () => {
    for (const color of ['yellow', 'green', 'pink', 'blue'] as const) {
      const [shape] = shapes(drawingOf({ kind: 'highlight', mark, color }, PAGE, measure));
      expect(pathData(shape!.steps)).toBe('M 60 80 L 360 80 L 360 280 L 60 280 Z');
      expect(shape).toMatchObject({
        fill: HIGHLIGHTS[color],
        stroke: null,
        opacity: HIGHLIGHT_OPACITY,
        multiply: true,
      });
    }
  });

  it('fills a whiteout solid, with nothing showing through', () => {
    const [shape] = shapes(drawingOf({ kind: 'whiteout', mark, color: '#FFFFFF' }, PAGE, measure));
    expect(pathData(shape!.steps)).toBe('M 60 80 L 360 80 L 360 280 L 60 280 Z');
    expect(shape).toMatchObject({ fill: '#ffffff', stroke: null, opacity: 1, multiply: false });
  });

  it('draws a rectangle’s outline inside its mark', () => {
    const [shape] = shapes(
      drawingOf({ kind: 'rect', mark, color: '#d92d20', width: 4, fill: null }, PAGE, measure),
    );
    expect(pathData(shape!.steps)).toBe('M 62 82 L 358 82 L 358 278 L 62 278 Z');
    expect(shape).toMatchObject({ fill: null, stroke: '#d92d20', strokeWidth: 4, opacity: 1 });
    const [filled] = shapes(
      drawingOf({ kind: 'rect', mark, color: '#d92d20', width: 4, fill: '#fde68a' }, PAGE, measure),
    );
    expect(filled!.fill).toBe('#fde68a');
  });

  it('draws an ellipse through the middles of its mark’s sides', () => {
    const [shape] = shapes(
      drawingOf({ kind: 'ellipse', mark, color: '#111111', width: 2, fill: null }, PAGE, measure),
    );
    const ends = shape!.steps.filter((step) => step[0] !== 'Z').map((step) => step.slice(-2));
    // Right, bottom, left, top, and back to the right: one point inside each side.
    expect(ends).toEqual([
      [359, 180],
      [210, 279],
      [61, 180],
      [210, 81],
      [359, 180],
    ]);
    // Every point of a quarter is on the ellipse to within a thousandth of its size.
    const [, x1, y1, x2, y2, x3, y3] = shape!.steps[1] as readonly [string, ...number[]];
    const t = 0.5;
    const bx =
      (1 - t) ** 3 * 359 + 3 * (1 - t) ** 2 * t * x1! + 3 * (1 - t) * t ** 2 * x2! + t ** 3 * x3!;
    const by =
      (1 - t) ** 3 * 180 + 3 * (1 - t) ** 2 * t * y1! + 3 * (1 - t) * t ** 2 * y2! + t ** 3 * y3!;
    expect(((bx - 210) / 149) ** 2 + ((by - 180) / 99) ** 2).toBeCloseTo(1, 3);
  });

  it('keeps an outline thicker than its mark inside the mark', () => {
    const thin: Mark = { x: 0.1, y: 0.1, width: 0.01, height: 0.5 };
    const [shape] = shapes(
      drawingOf(
        { kind: 'rect', mark: thin, color: '#111111', width: 12, fill: null },
        PAGE,
        measure,
      ),
    );
    expect(shape!.strokeWidth).toBe(6);
    expect(pathData(shape!.steps)).toBe('M 63 83 L 63 83 L 63 477 L 63 477 Z');
  });

  it('draws a line between its ends', () => {
    const line: Omit<Segment, 'id' | 'page'> = {
      kind: 'line',
      mark,
      from: { x: 0, y: 1 },
      to: { x: 1, y: 0 },
      color: '#1d4ed8',
      width: 3,
    };
    const [shape] = shapes(drawingOf(line, PAGE, measure));
    expect(pathData(shape!.steps)).toBe('M 60 280 L 360 80');
    expect(shape).toMatchObject({ stroke: '#1d4ed8', strokeWidth: 3, fill: null });
  });

  it('draws an arrow as a shaft and a filled head whose point is the end', () => {
    const arrow = draftSegment('arrow', { x: 0.2, y: 0.5 }, { x: 0.6, y: 0.5 }, PAGE, {
      strokeColor: '#111111',
      strokeWidth: 2,
    })!;
    const [shaft, head] = shapes(drawingOf(arrow, PAGE, measure));
    expect(arrowHead(2)).toBe(12);
    // The shaft starts at the start and stops inside the head; the head is 12 long, 10.08 wide.
    expect(shaft!.steps[0]!.slice(1).map((n) => Number((n as number).toFixed(2)))).toEqual([
      120, 400,
    ]);
    expect((shaft!.steps[1]![1] as number).toFixed(1)).toBe('349.8');
    expect(pathData(head!.steps, 1)).toBe('M 360 400 L 348 405 L 348 395 Z');
    expect(head).toMatchObject({ fill: '#111111', stroke: null });
    expect(shaft).toMatchObject({ stroke: '#111111', strokeWidth: 2 });
  });

  it('points an arrow’s head along its line at any angle', () => {
    for (const [dx, dy] of [
      [0.3, 0.2],
      [-0.25, 0.1],
      [0, -0.3],
      [-0.2, -0.2],
    ] as const) {
      const from = { x: 0.5, y: 0.5 };
      const to = { x: 0.5 + dx, y: 0.5 + dy };
      const arrow = draftSegment('arrow', from, to, PAGE, {
        strokeColor: '#111111',
        strokeWidth: 3,
      })!;
      const [, head] = shapes(drawingOf(arrow, PAGE, measure));
      const [tip, left, right] = head!.steps.map((step) => ({
        x: step[1] as number,
        y: step[2] as number,
      }));
      expect(tip!.x).toBeCloseTo(to.x * 600, 1);
      expect(tip!.y).toBeCloseTo(to.y * 800, 1);
      // The base is square to the line: its middle is one head-length back along it.
      const middle = { x: (left!.x + right!.x) / 2, y: (left!.y + right!.y) / 2 };
      const along = { x: dx * 600, y: dy * 800 };
      const length = Math.hypot(along.x, along.y);
      expect(Math.hypot(tip!.x - middle.x, tip!.y - middle.y)).toBeCloseTo(arrowHead(3), 1);
      expect(((tip!.x - middle.x) * along.x + (tip!.y - middle.y) * along.y) / length).toBeCloseTo(
        arrowHead(3),
        1,
      );
      expect((right!.x - left!.x) * along.x + (right!.y - left!.y) * along.y).toBeCloseTo(0, 0);
    }
  });

  it('shrinks the head of an arrow too short for a whole one', () => {
    const arrow = draftSegment('arrow', { x: 0.5, y: 0.5 }, { x: 0.51, y: 0.5 }, PAGE, {
      strokeColor: '#111111',
      strokeWidth: 8,
    })!;
    const [, head] = shapes(drawingOf(arrow, PAGE, measure));
    const base = head!.steps[1]![1] as number;
    expect(306 - base).toBeCloseTo(6 * 0.6, 1);
  });

  it('draws a freehand line through its points, stretched with its mark', () => {
    const ink: Omit<Ink, 'id' | 'page'> = {
      kind: 'ink',
      mark,
      points: [
        { x: 0, y: 0 },
        { x: 1, y: 0 },
        { x: 1, y: 1 },
      ],
      color: '#d92d20',
      width: 3,
    };
    const [shape] = shapes(drawingOf(ink, PAGE, measure));
    expect(pathData(shape!.steps)).toBe('M 60 80 L 210 80 C 310 80 360 113.33 360 180 L 360 280');
    expect(shape).toMatchObject({ stroke: '#d92d20', strokeWidth: 3, fill: null });
    const wider = { ...ink, mark: { ...mark, width: 0.25 } };
    expect(pathData(shapes(drawingOf(wider, PAGE, measure))[0]!.steps)).toBe(
      'M 60 80 L 135 80 C 185 80 210 113.33 210 180 L 210 280',
    );
  });

  it('sets text line by line on its baselines', () => {
    const note = fitText(
      text({
        auto: false,
        text: 'hello world foo',
        mark: { x: 0.1, y: 0.1, width: 0.11, height: 0.1 },
      }),
      PAGE,
      measure,
    );
    expect(glyphs(drawingOf(note, PAGE, measure))).toEqual([
      {
        type: 'text',
        text: 'hello',
        x: 63,
        y: expect.closeTo(80 + 2 + 8.7, 9),
        width: expect.closeTo(30, 9),
        face: 'mono',
        bold: false,
        size: 10,
        color: '#111111',
        drawn: 'font',
      },
      expect.objectContaining({
        text: 'world foo',
        x: 63,
        y: expect.closeTo(80 + 2 + 12 + 8.7, 9),
      }),
    ]);
  });

  it('draws nothing for a text box with no words', () => {
    expect(drawingOf(fitText(text({ text: '' }), PAGE, measure), PAGE, measure)).toEqual([]);
    expect(drawingOf(fitText(text({ text: ' \n ' }), PAGE, measure), PAGE, measure)).toEqual([]);
  });

  it('refuses a colour that is not one, and numbers that are not numbers', () => {
    for (const color of ['red', '#12', '#gggggg', 'javascript:alert(1)', '']) {
      expect(() => drawingOf({ kind: 'whiteout', mark, color }, PAGE, measure)).toThrow(
        `“${color}” is not a colour this tool can use.`,
      );
    }
    const bad: Mark = { x: 0.1, y: NaN, width: 0.2, height: 0.2 };
    expect(() =>
      drawingOf({ kind: 'highlight', mark: bad, color: 'yellow' }, PAGE, measure),
    ).toThrow('One of the edits could not be drawn. Remove it and try again.');
    expect(() =>
      drawingOf(
        { kind: 'highlight', mark, color: 'yellow' },
        { width: Infinity, height: 800 },
        measure,
      ),
    ).toThrow(ToolError);
    expect(() =>
      drawingOf(
        { kind: 'ink', mark, points: [{ x: Infinity, y: 0 }], color: '#111111', width: 2 },
        PAGE,
        measure,
      ),
    ).toThrow(ToolError);
  });

  it('falls back to yellow for a highlighter it does not know', () => {
    const [shape] = shapes(
      drawingOf({ kind: 'highlight', mark, color: '__proto__' as never }, PAGE, measure),
    );
    expect(shape!.fill).toBe(HIGHLIGHTS.yellow);
  });
});

/* ------------------------------------------------------------------------ */

describe('kindFor', () => {
  it('names the edit each tool makes', () => {
    expect(kindFor({ tool: 'select', shape: 'rect' })).toBeNull();
    expect(kindFor({ tool: 'text', shape: 'rect' })).toBe('text');
    expect(kindFor({ tool: 'highlight', shape: 'rect' })).toBe('highlight');
    expect(kindFor({ tool: 'draw', shape: 'rect' })).toBe('ink');
    expect(kindFor({ tool: 'whiteout', shape: 'rect' })).toBe('whiteout');
    for (const shape of ['rect', 'ellipse', 'line', 'arrow'] as const) {
      expect(kindFor({ tool: 'shape', shape })).toBe(shape);
    }
  });
});

describe('draftText', () => {
  it('puts the middle of the first line where the page was clicked', () => {
    const draft = draftText({ x: 0.5, y: 0.5 }, PAGE, options, measure) as TextNote;
    expect(draft).toMatchObject({
      kind: 'text',
      text: '',
      face: 'sans',
      size: 12,
      bold: false,
      auto: true,
    });
    expect(draft.mark.x * 600).toBeCloseTo(300 - TEXT_PAD.x, 9);
    const top = draft.mark.y * 800 + TEXT_PAD.y;
    expect(top + (12 * LINE_HEIGHT) / 2).toBeCloseTo(400, 9);
    expect('id' in draft).toBe(false);
  });

  it('takes the style in hand, with a size held to what the tool offers', () => {
    const styled = draftText(
      { x: 0.2, y: 0.2 },
      PAGE,
      { font: 'serif', fontSize: 500, bold: true, textColor: '#1D4ED8' },
      measure,
    ) as TextNote;
    expect(styled).toMatchObject({ face: 'serif', size: 96, bold: true, color: '#1d4ed8' });
    const tiny = draftText({ x: 0.2, y: 0.2 }, PAGE, { ...options, fontSize: NaN }, measure);
    expect(tiny).toMatchObject({ size: 12 });
  });

  it('stays on the page when the click is at its very edge', () => {
    const draft = draftText({ x: 1, y: 1 }, PAGE, options, measure);
    expect(draft.mark.x + draft.mark.width).toBeLessThanOrEqual(1 + 1e-9);
    expect(draft.mark.y + draft.mark.height).toBeLessThanOrEqual(1 + 1e-9);
  });
});

describe('draftBox', () => {
  it('makes the box between the ends of a drag, in any direction', () => {
    const forward = draftBox('highlight', { x: 0.2, y: 0.3 }, { x: 0.6, y: 0.35 }, options);
    const backward = draftBox('highlight', { x: 0.6, y: 0.35 }, { x: 0.2, y: 0.3 }, options);
    expect(forward).toEqual(backward);
    expect(forward!.mark.x).toBeCloseTo(0.2, 9);
    expect(forward!.mark.width).toBeCloseTo(0.4, 9);
    expect(forward).toMatchObject({ kind: 'highlight', color: 'yellow' });
  });

  it('gives each kind its own style', () => {
    const from = { x: 0.2, y: 0.2 };
    const to = { x: 0.5, y: 0.5 };
    expect(draftBox('whiteout', from, to, options)).toMatchObject({
      kind: 'whiteout',
      color: '#ffffff',
    });
    expect(draftBox('rect', from, to, options)).toMatchObject({
      kind: 'rect',
      color: '#d92d20',
      width: 2,
      fill: null,
    });
    expect(
      draftBox('ellipse', from, to, { ...options, fill: true, strokeWidth: 100 }),
    ).toMatchObject({
      kind: 'ellipse',
      fill: '#fde68a',
      width: 24,
    });
  });

  it('cuts a drag that leaves the page to the page', () => {
    const draft = draftBox('whiteout', { x: -0.5, y: 0.9 }, { x: 0.3, y: 1.7 }, options);
    expect(draft!.mark).toEqual({ x: 0, y: 0.9, width: 0.3, height: expect.closeTo(0.1, 9) });
  });

  it('takes a slip of the finger for nothing', () => {
    expect(draftBox('rect', { x: 0.2, y: 0.2 }, { x: 0.2, y: 0.2 }, options)).toBeNull();
    expect(draftBox('rect', { x: 0.2, y: 0.2 }, { x: 0.203, y: 0.9 }, options)).toBeNull();
    expect(draftBox('rect', { x: NaN, y: 0.2 }, { x: 0.5, y: 0.9 }, options)).toBeNull();
  });
});

describe('snapEnd', () => {
  it('turns a line onto the nearest eighth of a turn, as it looks on the page', () => {
    const from = { x: 0.5, y: 0.5 };
    // Nearly level: level. The page is taller than wide, so 45 degrees is not equal fractions.
    const level = snapEnd(from, { x: 0.7, y: 0.51 }, PAGE);
    expect(level.y).toBeCloseTo(0.5, 9);
    const diagonal = snapEnd(from, { x: 0.7, y: 0.64 }, PAGE);
    expect((diagonal.x - 0.5) * 600).toBeCloseTo((diagonal.y - 0.5) * 800, 6);
    const up = snapEnd(from, { x: 0.51, y: 0.2 }, PAGE);
    expect(up.x).toBeCloseTo(0.5, 9);
    expect(snapEnd(from, from, PAGE)).toEqual(from);
  });

  it('keeps the length of the drag', () => {
    const from = { x: 0.2, y: 0.2 };
    const to = { x: 0.6, y: 0.3 };
    const snapped = snapEnd(from, to, PAGE);
    const length = (a: typeof from, b: typeof from) =>
      Math.hypot((b.x - a.x) * 600, (b.y - a.y) * 800);
    expect(length(from, snapped)).toBeCloseTo(length(from, to), 6);
  });
});

describe('draftSegment', () => {
  const ends = (draft: Segment | Omit<Segment, 'id' | 'page'>) => ({
    from: {
      x: (draft.mark.x + draft.from.x * draft.mark.width) * 600,
      y: (draft.mark.y + draft.from.y * draft.mark.height) * 800,
    },
    to: {
      x: (draft.mark.x + draft.to.x * draft.mark.width) * 600,
      y: (draft.mark.y + draft.to.y * draft.mark.height) * 800,
    },
  });

  it('holds its ends as fractions of a mark that has room for its thickness', () => {
    const draft = draftSegment(
      'line',
      { x: 0.2, y: 0.3 },
      { x: 0.7, y: 0.6 },
      PAGE,
      options,
    ) as Segment;
    expect(draft).toMatchObject({ kind: 'line', color: '#d92d20', width: 2 });
    expect(ends(draft).from.x).toBeCloseTo(120, 1);
    expect(ends(draft).from.y).toBeCloseTo(240, 1);
    expect(ends(draft).to.x).toBeCloseTo(420, 1);
    expect(ends(draft).to.y).toBeCloseTo(480, 1);
    expect(draft.mark.x * 600).toBeCloseTo(119, 6);
    expect((draft.mark.x + draft.mark.width) * 600).toBeCloseTo(421, 6);
  });

  it('gives a level or upright line a mark a finger can still take hold of', () => {
    const level = draftSegment(
      'line',
      { x: 0.2, y: 0.5 },
      { x: 0.6, y: 0.5 },
      PAGE,
      options,
    ) as Segment;
    expect(level.mark.height).toBeGreaterThanOrEqual(0.01 - 1e-12);
    expect(ends(level).from.y).toBeCloseTo(400, 1);
    expect(ends(level).to.y).toBeCloseTo(400, 1);
    const upright = draftSegment(
      'arrow',
      { x: 0.5, y: 0.9 },
      { x: 0.5, y: 0.1 },
      PAGE,
      options,
    ) as Segment;
    expect(ends(upright).to.y).toBeCloseTo(80, 1);
    // An arrow's mark also holds the corners of its head.
    expect(upright.mark.width * 600).toBeCloseTo(2 * arrowHead(2) * 0.42, 6);
  });

  it('keeps a line drawn along the edge of the page on the page', () => {
    const draft = draftSegment('arrow', { x: 0, y: 0 }, { x: 1.4, y: 0 }, PAGE, options) as Segment;
    expect(draft.mark.x).toBe(0);
    expect(draft.mark.y).toBe(0);
    expect(draft.mark.x + draft.mark.width).toBeCloseTo(1, 9);
    expect(ends(draft).to).toEqual({ x: expect.closeTo(600, 1), y: expect.closeTo(0, 1) });
  });

  it('takes a drag too short to be a line for nothing', () => {
    expect(
      draftSegment('line', { x: 0.5, y: 0.5 }, { x: 0.503, y: 0.5 }, PAGE, options),
    ).toBeNull();
    expect(draftSegment('line', { x: 0.5, y: NaN }, { x: 0.9, y: 0.5 }, PAGE, options)).toBeNull();
  });
});

describe('draftInk', () => {
  const stroke = (count: number) =>
    Array.from({ length: count }, (_, index) => ({
      x: 0.2 + (0.4 * index) / (count - 1),
      y: 0.5 + 0.1 * Math.sin((index / (count - 1)) * Math.PI * 2),
      time: index * 8,
    }));

  it('boxes the line, with room for its thickness, and holds it as fractions of the box', () => {
    const draft = draftInk(stroke(60), PAGE, { penColor: '#1D4ED8', penWidth: 4 }) as Ink;
    expect(draft).toMatchObject({ kind: 'ink', color: '#1d4ed8', width: 4 });
    expect(draft.mark.x * 600).toBeCloseTo(120 - 2, 1);
    expect((draft.mark.x + draft.mark.width) * 600).toBeCloseTo(360 + 2, 1);
    for (const point of draft.points) {
      expect(point.x).toBeGreaterThanOrEqual(0);
      expect(point.x).toBeLessThanOrEqual(1);
      expect(point.y).toBeGreaterThanOrEqual(0);
      expect(point.y).toBeLessThanOrEqual(1);
    }
    // It still starts and ends where the pen did.
    const at = (point: { x: number; y: number }) => ({
      x: (draft.mark.x + point.x * draft.mark.width) * 600,
      y: (draft.mark.y + point.y * draft.mark.height) * 800,
    });
    expect(at(draft.points[0]!).x).toBeCloseTo(120, 1);
    expect(at(draft.points[0]!).y).toBeCloseTo(400, 1);
    expect(at(draft.points[draft.points.length - 1]!).x).toBeCloseTo(360, 1);
  });

  it('never moves the line further than its own thickness when smoothing it', () => {
    const drawn = stroke(200);
    const draft = draftInk(drawn, PAGE, { penColor: '#111111', penWidth: 2 }) as Ink;
    for (const point of draft.points) {
      const x = (draft.mark.x + point.x * draft.mark.width) * 600;
      const y = (draft.mark.y + point.y * draft.mark.height) * 800;
      const nearest = Math.min(
        ...drawn.map((each) => Math.hypot(each.x * 600 - x, each.y * 800 - y)),
      );
      expect(nearest).toBeLessThanOrEqual(2.05);
    }
  });

  it('keeps a tap as a dot inside a mark that can be taken hold of', () => {
    const draft = draftInk([{ x: 0.5, y: 0.5, time: 0 }], PAGE, options) as Ink;
    expect(draft.points).toHaveLength(1);
    expect(draft.mark.width).toBeCloseTo(0.01, 9);
    expect(draft.mark.height).toBeCloseTo(0.01, 9);
    expect(draft.points[0]).toEqual({ x: 0.5, y: 0.5 });
  });

  it('drops samples that are not numbers and keeps the rest', () => {
    const draft = draftInk(
      [
        { x: 0.2, y: 0.2, time: 0 },
        { x: NaN, y: 0.3, time: 8 },
        { x: 0.3, y: Infinity, time: 16 },
        { x: 0.4, y: 0.4, time: 24 },
      ],
      PAGE,
      options,
    ) as Ink;
    expect(draft.points).toHaveLength(2);
    expect(draftInk([], PAGE, options)).toBeNull();
    expect(draftInk([{ x: NaN, y: NaN, time: 0 }], PAGE, options)).toBeNull();
  });

  it('thins a line held down for minutes to what a file should carry', () => {
    const long = Array.from({ length: 60_000 }, (_, index) => ({
      x: 0.5 + 0.45 * Math.cos(index / 40) * (index / 60_000),
      y: 0.5 + 0.45 * Math.sin(index / 40) * (index / 60_000),
      time: index,
    }));
    const draft = draftInk(long, PAGE, { penColor: '#111111', penWidth: 1 }) as Ink;
    expect(draft.points.length).toBeLessThanOrEqual(MOST_INK_POINTS);
    expect(draft.points.length).toBeGreaterThan(500);
  });
});

describe('draftDefault', () => {
  it('places an edit of every kind but a freehand line mid-page', () => {
    for (const kind of [
      'text',
      'highlight',
      'whiteout',
      'rect',
      'ellipse',
      'line',
      'arrow',
    ] as const) {
      const draft = draftDefault(kind, PAGE, options, measure)!;
      expect(draft.kind).toBe(kind);
      const middle = {
        x: draft.mark.x + draft.mark.width / 2,
        y: draft.mark.y + draft.mark.height / 2,
      };
      expect(middle.x).toBeGreaterThan(0.3);
      expect(middle.x).toBeLessThan(0.7);
      expect(middle.y).toBeGreaterThan(0.4);
      expect(middle.y).toBeLessThan(0.6);
      if (kind !== 'text') expect(drawingOf(draft, PAGE, measure).length).toBeGreaterThan(0);
    }
  });
});

/* ------------------------------------------------------------------------ */

describe('withMark', () => {
  const box: Outline = {
    id: 'b',
    page: 1,
    kind: 'rect',
    mark: { x: 0.1, y: 0.1, width: 0.2, height: 0.2 },
    color: '#111111',
    width: 2,
    fill: null,
  };

  it('moves and resizes a shape, kept on the page', () => {
    expect(withMark(box, { x: 0.5, y: 0.6, width: 0.3, height: 0.1 }, PAGE, measure).mark).toEqual({
      x: 0.5,
      y: 0.6,
      width: 0.3,
      height: 0.1,
    });
    expect(withMark(box, { x: 0.95, y: -1, width: 0.3, height: 0.1 }, PAGE, measure).mark).toEqual({
      x: 0.7,
      y: 0,
      width: 0.3,
      height: 0.1,
    });
    expect(() => withMark(box, { x: 0, y: 0, width: -1, height: 1 }, PAGE, measure)).toThrow(
      ToolError,
    );
  });

  it('moves a text box without changing how it wraps', () => {
    const note = fitText(text({ text: 'hello world' }), PAGE, measure);
    const moved = withMark(note, { ...note.mark, x: 0.3, y: 0.4 }, PAGE, measure) as TextNote;
    expect(moved.mark).toEqual({ ...note.mark, x: 0.3, y: 0.4 });
    expect(moved.auto).toBe(true);
  });

  it('sets a text box’s width when it is resized, and keeps the height its lines need', () => {
    const note = fitText(text({ text: 'hello world foo' }), PAGE, measure);
    expect(note.mark.height).toBeCloseTo(16 / 800, 9);
    // Dragged from the right to 66 points wide and far too tall: two lines, no more.
    const narrowed = withMark(
      note,
      { ...note.mark, width: 66 / 600, height: 0.5 },
      PAGE,
      measure,
    ) as TextNote;
    expect(narrowed.auto).toBe(false);
    expect(narrowed.mark.x).toBe(note.mark.x);
    expect(narrowed.mark.y).toBe(note.mark.y);
    expect(narrowed.mark.width).toBeCloseTo(66 / 600, 9);
    expect(narrowed.mark.height).toBeCloseTo(28 / 800, 9);
  });

  it('keeps the right edge of a text box dragged from its left', () => {
    const note = fitText(text({ text: 'hello world foo' }), PAGE, measure);
    const right = note.mark.x + note.mark.width;
    const dragged = withMark(
      note,
      { x: right - 66 / 600, y: 0.05, width: 66 / 600, height: note.mark.height + 0.05 },
      PAGE,
      measure,
    ) as TextNote;
    expect(dragged.mark.x + dragged.mark.width).toBeCloseTo(right, 9);
    expect(dragged.mark.y).toBe(note.mark.y);
  });

  it('never makes a text box narrower than one letter', () => {
    const note = fitText(text({ text: 'hello' }), PAGE, measure);
    const squeezed = withMark(note, { ...note.mark, width: 0.0001 }, PAGE, measure);
    expect(squeezed.mark.width).toBeCloseTo(minTextWidth(10) / 600, 9);
  });
});

describe('withText', () => {
  it('refits the box to the new words', () => {
    const note = fitText(text({ text: 'a' }), PAGE, measure);
    const longer = withText(note, 'a\nbb\nccc', PAGE, measure);
    expect(longer.text).toBe('a\nbb\nccc');
    expect(longer.mark.height).toBeCloseTo((4 + 36) / 800, 9);
    expect(longer.mark.width).toBeCloseTo((6 + 18) / 600, 9);
  });

  it('refuses more than a box holds', () => {
    const note = fitText(text(), PAGE, measure);
    expect(withText(note, 'x'.repeat(MOST_TEXT), PAGE, measure).text).toHaveLength(MOST_TEXT);
    expect(() => withText(note, 'x'.repeat(MOST_TEXT + 1), PAGE, measure)).toThrow(
      'A text box holds up to 5,000 characters. Start another box for the rest.',
    );
  });
});

describe('styleOf and restyle', () => {
  const mark: Mark = { x: 0.2, y: 0.2, width: 0.2, height: 0.1 };
  const all: Annotation[] = [
    text({ id: 'a' }),
    { id: 'b', page: 1, kind: 'highlight', mark, color: 'pink' },
    { id: 'c', page: 1, kind: 'ink', mark, points: [{ x: 0, y: 0 }], color: '#15803d', width: 6 },
    { id: 'd', page: 1, kind: 'rect', mark, color: '#1d4ed8', width: 3, fill: '#fffbeb' },
    { id: 'e', page: 1, kind: 'ellipse', mark, color: '#1d4ed8', width: 3, fill: null },
    {
      id: 'f',
      page: 1,
      kind: 'arrow',
      mark,
      from: { x: 0, y: 0 },
      to: { x: 1, y: 1 },
      color: '#111111',
      width: 1,
    },
    { id: 'g', page: 1, kind: 'whiteout', mark, color: '#fffbeb' },
  ];

  it('reads back the options an edit was made with', () => {
    expect(styleOf(all[0]!)).toEqual({
      font: 'mono',
      fontSize: 10,
      bold: false,
      textColor: '#111111',
    });
    expect(styleOf(all[1]!)).toEqual({ highlightColor: 'pink' });
    expect(styleOf(all[2]!)).toEqual({ penColor: '#15803d', penWidth: 6 });
    expect(styleOf(all[3]!)).toEqual({
      shape: 'rect',
      strokeColor: '#1d4ed8',
      strokeWidth: 3,
      fill: true,
      fillColor: '#fffbeb',
    });
    expect(styleOf(all[4]!)).toEqual({
      shape: 'ellipse',
      strokeColor: '#1d4ed8',
      strokeWidth: 3,
      fill: false,
    });
    expect(styleOf(all[5]!)).toEqual({ shape: 'arrow', strokeColor: '#111111', strokeWidth: 1 });
    expect(styleOf(all[6]!)).toEqual({ whiteoutColor: '#fffbeb' });
  });

  it('an edit restyled with its own style is unchanged', () => {
    for (const annotation of all) {
      const own = { ...options, ...styleOf(annotation) };
      for (const key of Object.keys(fields) as (keyof Options)[]) {
        const again = restyle(annotation, key, own, PAGE, measure);
        expect({ ...again, mark: annotation.mark }, `${annotation.kind} ${key}`).toEqual(
          annotation,
        );
      }
    }
  });

  it('changes what the option means to the edit, and nothing else', () => {
    const next: Options = {
      ...options,
      font: 'serif',
      fontSize: 24,
      bold: true,
      textColor: '#D92D20',
      highlightColor: 'blue',
      penColor: '#f59e0b',
      penWidth: 12,
      strokeColor: '#15803d',
      strokeWidth: 8,
      fill: true,
      fillColor: '#111111',
      whiteoutColor: '#fde68a',
    };
    const note = fitText(text({ text: 'hello' }), PAGE, measure);
    const bigger = restyle(note, 'fontSize', next, PAGE, measure) as TextNote;
    expect(bigger.size).toBe(24);
    expect(bigger.face).toBe('mono');
    // The box grows with its text: five characters of 14.4 points, one line of 28.8.
    expect(bigger.mark.width).toBeCloseTo((6 + 72) / 600, 9);
    expect(bigger.mark.height).toBeCloseTo((4 + 28.8) / 800, 9);
    expect(restyle(note, 'font', next, PAGE, measure)).toMatchObject({ face: 'serif', size: 10 });
    expect(restyle(note, 'bold', next, PAGE, measure)).toMatchObject({ bold: true });
    expect(restyle(note, 'textColor', next, PAGE, measure)).toMatchObject({ color: '#d92d20' });
    expect(restyle(note, 'penColor', next, PAGE, measure)).toBe(note);

    expect(restyle(all[1]!, 'highlightColor', next, PAGE, measure)).toMatchObject({
      color: 'blue',
    });
    expect(restyle(all[2]!, 'penColor', next, PAGE, measure)).toMatchObject({
      color: '#f59e0b',
      width: 6,
    });
    expect(restyle(all[2]!, 'penWidth', next, PAGE, measure)).toMatchObject({ width: 12 });
    expect(restyle(all[3]!, 'strokeColor', next, PAGE, measure)).toMatchObject({
      color: '#15803d',
    });
    expect(restyle(all[3]!, 'strokeWidth', next, PAGE, measure)).toMatchObject({ width: 8 });
    expect(restyle(all[5]!, 'strokeWidth', next, PAGE, measure)).toMatchObject({ width: 8 });
    expect(restyle(all[6]!, 'whiteoutColor', next, PAGE, measure)).toMatchObject({
      color: '#fde68a',
    });
    expect(restyle(all[6]!, 'strokeColor', next, PAGE, measure)).toBe(all[6]);
  });

  it('turns a fill on with the colour in hand, off again, and recolours only a fill that is on', () => {
    const open = all[4]!;
    const on = { ...options, fill: true, fillColor: '#fde68a' };
    expect(restyle(open, 'fill', on, PAGE, measure)).toMatchObject({ fill: '#fde68a' });
    expect(restyle(all[3]!, 'fill', { ...on, fill: false }, PAGE, measure)).toMatchObject({
      fill: null,
    });
    expect(restyle(all[3]!, 'fillColor', on, PAGE, measure)).toMatchObject({ fill: '#fde68a' });
    expect(restyle(open, 'fillColor', { ...on, fill: false }, PAGE, measure)).toBe(open);
  });

  it('turns a shape into its sibling, never into something of another build', () => {
    expect(
      restyle(all[3]!, 'shape', { ...options, shape: 'ellipse' }, PAGE, measure),
    ).toMatchObject({
      kind: 'ellipse',
      fill: '#fffbeb',
    });
    expect(restyle(all[3]!, 'shape', { ...options, shape: 'arrow' }, PAGE, measure)).toBe(all[3]);
    expect(restyle(all[5]!, 'shape', { ...options, shape: 'line' }, PAGE, measure)).toMatchObject({
      kind: 'line',
      to: { x: 1, y: 1 },
    });
    expect(restyle(all[5]!, 'shape', { ...options, shape: 'rect' }, PAGE, measure)).toBe(all[5]);
  });

  it('refuses a colour that is not one', () => {
    expect(() =>
      restyle(all[6]!, 'whiteoutColor', { ...options, whiteoutColor: 'white' }, PAGE, measure),
    ).toThrow('“white” is not a colour this tool can use.');
  });
});

describe('textAt', () => {
  const cover: Annotation = {
    id: 'w',
    page: 1,
    kind: 'whiteout',
    mark: { x: 0.1, y: 0.1, width: 0.5, height: 0.5 },
    color: '#ffffff',
  };
  const under = text({ id: 'a', mark: { x: 0.2, y: 0.2, width: 0.2, height: 0.1 } });
  const over = text({ id: 'b', mark: { x: 0.3, y: 0.25, width: 0.2, height: 0.1 } });

  it('finds the text box under a point, the one made last where two overlap', () => {
    expect(textAt([under, over], { x: 0.25, y: 0.22 })?.id).toBe('a');
    expect(textAt([under, over], { x: 0.35, y: 0.28 })?.id).toBe('b');
    expect(textAt([over, under], { x: 0.35, y: 0.28 })?.id).toBe('a');
    expect(textAt([under, over], { x: 0.45, y: 0.33 })?.id).toBe('b');
    // The edges count as inside.
    expect(textAt([under], { x: 0.2, y: 0.3 })?.id).toBe('a');
  });

  it('looks through every other kind of edit, so text can be typed over a cover', () => {
    expect(textAt([cover], { x: 0.3, y: 0.3 })).toBeNull();
    expect(textAt([under, cover], { x: 0.25, y: 0.22 })?.id).toBe('a');
    expect(textAt([under, cover], { x: 0.5, y: 0.5 })).toBeNull();
  });

  it('finds nothing off the boxes, on an empty page, or at a point that is not one', () => {
    expect(textAt([under, over], { x: 0.9, y: 0.9 })).toBeNull();
    expect(textAt([], { x: 0.3, y: 0.3 })).toBeNull();
    expect(textAt([under], { x: NaN, y: 0.25 })).toBeNull();
  });
});

describe('labelAll, countByPage, summarize, editedName', () => {
  const mark: Mark = { x: 0.2, y: 0.2, width: 0.2, height: 0.1 };
  const list: Annotation[] = [
    { id: 'h1', page: 2, kind: 'highlight', mark, color: 'yellow' },
    text({ id: 't1', page: 1 }),
    { id: 'h2', page: 2, kind: 'highlight', mark, color: 'green' },
    { id: 'w1', page: 5, kind: 'whiteout', mark, color: '#ffffff' },
    { id: 'i1', page: 2, kind: 'ink', mark, points: [], color: '#111111', width: 2 },
    { id: 'r1', page: 1, kind: 'rect', mark, color: '#111111', width: 2, fill: null },
    { id: 'e1', page: 1, kind: 'ellipse', mark, color: '#111111', width: 2, fill: null },
    {
      id: 'l1',
      page: 1,
      kind: 'line',
      mark,
      from: { x: 0, y: 0 },
      to: { x: 1, y: 1 },
      color: '#111111',
      width: 2,
    },
    {
      id: 'a1',
      page: 1,
      kind: 'arrow',
      mark,
      from: { x: 0, y: 0 },
      to: { x: 1, y: 1 },
      color: '#111111',
      width: 2,
    },
  ];

  it('numbers each kind in the order its edits were made', () => {
    expect([...labelAll(list)]).toEqual([
      ['h1', 'Highlight 1'],
      ['t1', 'Text 1'],
      ['h2', 'Highlight 2'],
      ['w1', 'Whiteout 1'],
      ['i1', 'Drawing 1'],
      ['r1', 'Rectangle 1'],
      ['e1', 'Ellipse 1'],
      ['l1', 'Line 1'],
      ['a1', 'Arrow 1'],
    ]);
    expect(labelAll([]).size).toBe(0);
  });

  it('counts edits and the pages they are on', () => {
    expect([...countByPage(list)].sort()).toEqual([
      [1, 5],
      [2, 3],
      [5, 1],
    ]);
    expect(summarize(list)).toEqual({ edits: 9, pages: 3 });
    expect(summarize([])).toEqual({ edits: 0, pages: 0 });
  });

  it('names the copy after the original', () => {
    expect(editedName('Lease.PDF')).toBe('Lease-edited.pdf');
    expect(editedName('notes')).toBe('notes-edited.pdf');
    expect(editedName('.pdf')).toBe('document-edited.pdf');
  });
});

/* ------------------------------------------------------------------------ */

describe('history', () => {
  it('undoes and redoes step by step', () => {
    let history = startHistory('a');
    expect(canUndo(history)).toBe(false);
    history = commit(history, 'b');
    history = commit(history, 'c');
    expect(history.present).toBe('c');
    history = undo(history);
    expect(history.present).toBe('b');
    expect(canRedo(history)).toBe(true);
    history = undo(undo(undo(history)));
    expect(history.present).toBe('a');
    history = redo(redo(history));
    expect(history.present).toBe('c');
    expect(redo(history)).toBe(history);
  });

  it('forgets what was undone once something new is done', () => {
    const history = commit(undo(commit(commit(startHistory('a'), 'b'), 'c')), 'd');
    expect(history.present).toBe('d');
    expect(canRedo(history)).toBe(false);
    expect(undo(history).present).toBe('b');
  });

  it('joins steps with the same tag into one, and only those', () => {
    let history = startHistory(0);
    for (const next of [1, 2, 3]) history = commit(history, next, 'drag#1');
    expect(history.past).toEqual([0]);
    history = commit(history, 4, 'drag#2');
    history = commit(history, 5, 'drag#2');
    history = commit(history, 6);
    history = commit(history, 7);
    expect(history.past).toEqual([0, 3, 5, 6]);
    expect(undo(history).present).toBe(6);
    // After an undo the next change is a step of its own, whatever its tag.
    history = commit(undo(undo(history)), 8, 'drag#2');
    expect(history.past).toEqual([0, 3, 5]);
  });

  it('treats the same state as no step', () => {
    const history = commit(startHistory('a'), 'b');
    expect(commit(history, 'b')).toBe(history);
  });

  it('discards a step so that it cannot be redone', () => {
    const history = commit(commit(startHistory('a'), 'b'), 'c', 'text');
    const dropped = discard(history);
    expect(dropped.present).toBe('b');
    expect(canRedo(dropped)).toBe(false);
    expect(dropped.past).toEqual(['a']);
    expect(discard(startHistory('a')).present).toBe('a');
  });

  it('keeps a limited number of steps', () => {
    let history = startHistory(0);
    for (let step = 1; step <= MOST_UNDO + 50; step += 1) history = commit(history, step);
    expect(history.past).toHaveLength(MOST_UNDO);
    expect(history.past[0]).toBe(50);
  });
});

describe('zoom', () => {
  const letter: Size = { width: 612, height: 792 };

  it('fits the column, up to a readable width', () => {
    expect(stageWidth('fit', letter, 700)).toBe(700);
    expect(stageWidth('fit', letter, 2000)).toBe(FIT_WIDEST);
    expect(stageWidth('fit', letter, 0)).toBe(1);
  });

  it('draws a page at 100% as large as it prints', () => {
    expect(stageWidth(100, letter, 700)).toBeCloseTo(816, 9);
    expect(stageWidth(50, letter, 700)).toBeCloseTo(408, 9);
    expect(stageWidth(100_000, letter, 700)).toBeCloseTo(816 * 8, 9);
    expect(zoomPercent(816, letter)).toBe(100);
    expect(zoomPercent(700, letter)).toBe(86);
    expect(zoomPercent(0, letter)).toBe(100);
    expect(zoomPercent(700, { width: 0, height: 0 })).toBe(100);
  });

  it('steps to the next stop above or below, and stops at the ends', () => {
    expect(stepZoom(86, 1)).toBe(100);
    expect(stepZoom(86, -1)).toBe(75);
    expect(stepZoom(100, 1)).toBe(125);
    expect(stepZoom(100, -1)).toBe(75);
    expect(stepZoom(400, 1)).toBe(400);
    expect(stepZoom(50, -1)).toBe(50);
    expect(stepZoom(12, -1)).toBe(50);
  });
});

/* ------------------------------------------------------------------------ */

describe('displayMatrix', () => {
  const at = (matrix: readonly number[], u: number, v: number) => ({
    x: matrix[0]! * u + matrix[2]! * v + matrix[4]!,
    y: matrix[1]! * u + matrix[3]! * v + matrix[5]!,
  });
  const frame = (rotation: number) => ({ x: 10, y: 20, width: 400, height: 600, rotation });

  it('takes the shown page’s corners to the crop box’s corners, at every turn', () => {
    // An upright page: the shown bottom left is the crop box's bottom left.
    const upright = displayMatrix(frame(0), { width: 400, height: 600 });
    expect(at(upright, 0, 0)).toEqual({ x: 10, y: 20 });
    expect(at(upright, 400, 600)).toEqual({ x: 410, y: 620 });
    // Turned a quarter clockwise, the page's left edge is shown at the top.
    const quarter = displayMatrix(frame(90), { width: 600, height: 400 });
    expect(at(quarter, 0, 400)).toEqual({ x: 10, y: 20 });
    expect(at(quarter, 0, 0)).toEqual({ x: 410, y: 20 });
    expect(at(quarter, 600, 0)).toEqual({ x: 410, y: 620 });
    // Upside down: the shown bottom left is the crop box's top right.
    const half = displayMatrix(frame(180), { width: 400, height: 600 });
    expect(at(half, 0, 0)).toEqual({ x: 410, y: 620 });
    expect(at(half, 400, 600)).toEqual({ x: 10, y: 20 });
    // Three quarters: the page's right edge is shown at the top.
    const three = displayMatrix(frame(270), { width: 600, height: 400 });
    expect(at(three, 0, 0)).toEqual({ x: 10, y: 620 });
    expect(at(three, 600, 400)).toEqual({ x: 410, y: 20 });
    expect(displayMatrix(frame(-90), { width: 600, height: 400 })).toEqual(three);
  });

  it('scales when the page was measured in other units than the file’s', () => {
    const doubled = displayMatrix(frame(90), { width: 300, height: 200 });
    expect(at(doubled, 300, 0)).toEqual({ x: 410, y: 620 });
    expect(at(doubled, 0, 200)).toEqual({ x: 10, y: 20 });
  });

  it('refuses a page shown with no size', () => {
    expect(() => displayMatrix(frame(0), { width: 0, height: 600 })).toThrow(ToolError);
    expect(() => displayMatrix(frame(0), { width: NaN, height: 600 })).toThrow(ToolError);
  });
});

/** A real PNG of one colour with an alpha channel, so pdf-lib can embed it. */
function png(width: number, height: number, rgba = [0, 0, 0, 255]): Uint8Array {
  const chunk = (type: string, data: Buffer) => {
    const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
    const out = Buffer.alloc(body.length + 8);
    out.writeUInt32BE(data.length, 0);
    body.copy(out, 4);
    out.writeUInt32BE(crc32(body), body.length + 4);
    return out;
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8;
  header[9] = 6;
  const row = Buffer.concat([Buffer.from([0]), Buffer.from(Array(width).fill(rgba).flat())]);
  return new Uint8Array(
    Buffer.concat([
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
      chunk('IHDR', header),
      chunk('IDAT', deflateSync(Buffer.concat(Array<Buffer>(height).fill(row)))),
      chunk('IEND', Buffer.alloc(0)),
    ]),
  );
}

const fakeRaster = (label: string): RasterText => ({
  png: png(4, 2, [label.length, 0, 0, 255]),
  width: 20,
  height: 12,
  ascent: 9,
  descent: 3,
});

describe('rasterizeRuns', () => {
  const run = (over: Partial<Glyphs>): Glyphs => ({
    type: 'text',
    text: '✓',
    x: 100,
    y: 200,
    width: 10,
    face: 'sans',
    bold: false,
    size: 10,
    color: '#d92d20',
    drawn: 'image',
    ...over,
  });

  it('puts a picture on the baseline in place of each run the fonts cannot write', async () => {
    const calls: unknown[] = [];
    const out = await rasterizeRuns(
      [{ page: 1, shown: PAGE, items: [run({ text: 'ok', drawn: 'font' }), run({})] }],
      async (words, style) => {
        calls.push([words, style]);
        return fakeRaster(words);
      },
    );
    expect(calls).toEqual([
      [
        '✓',
        { size: 10, font: 'sans', bold: false, color: { r: 217 / 255, g: 45 / 255, b: 32 / 255 } },
      ],
    ]);
    expect(out.imageRuns).toBe(1);
    expect(out.images).toHaveLength(1);
    expect(out.drawings[0]!.items).toEqual([
      run({ text: 'ok', drawn: 'font' }),
      { type: 'image', image: 0, x: 100, y: 191, width: 20, height: 12 },
    ]);
  });

  it('draws each distinct run once, however often it is used, separating bold from regular', async () => {
    const calls: unknown[] = [];
    const out = await rasterizeRuns(
      [
        {
          page: 1,
          shown: PAGE,
          items: [run({}), run({ x: 300 }), run({ size: 20 }), run({ bold: true })],
        },
        {
          page: 3,
          shown: PAGE,
          items: [run({}), run({ color: '#111111' }), run({ face: 'serif' }), run({ bold: true })],
        },
      ],
      async (words, style) => {
        calls.push([words, style]);
        return fakeRaster(words);
      },
    );
    expect(calls).toHaveLength(5);
    expect(calls[2]).toEqual([
      '✓',
      { size: 10, font: 'sans', bold: true, color: { r: 217 / 255, g: 45 / 255, b: 32 / 255 } },
    ]);
    expect(out.images).toHaveLength(5);
    expect(out.imageRuns).toBe(8);
    expect(out.drawings[1]!.items.map((item) => (item.type === 'image' ? item.image : -1))).toEqual(
      [0, 3, 4, 2],
    );
  });

  it('leaves drawings with nothing to draw as pictures alone, and stops when asked', async () => {
    const drawings: PageDrawing[] = [{ page: 1, shown: PAGE, items: [run({ drawn: 'font' })] }];
    const out = await rasterizeRuns(drawings, async () => {
      throw new Error('not called');
    });
    expect(out).toEqual({ drawings, images: [], imageRuns: 0 });
    const stopped = new AbortController();
    stopped.abort();
    await expect(
      rasterizeRuns(
        [{ page: 1, shown: PAGE, items: [run({})] }],
        async (w) => fakeRaster(w),
        stopped.signal,
      ),
    ).rejects.toMatchObject({ name: 'AbortError' });
  });
});

describe('drawPages', () => {
  const mark: Mark = { x: 0.2, y: 0.2, width: 0.2, height: 0.1 };
  const sizes = new Map([
    [1, PAGE],
    [3, { width: 300, height: 300 }],
  ]);

  it('groups what is drawn by page, pages in order, each page’s edits oldest first', () => {
    const drawings = drawPages(
      [
        { id: 'a', page: 3, kind: 'whiteout', mark, color: '#ffffff' },
        { id: 'b', page: 1, kind: 'whiteout', mark, color: '#ffffff' },
        fitText(text({ id: 'c', page: 3, text: 'on top' }), sizes.get(3)!, measure),
      ],
      sizes,
      measure,
    );
    expect(drawings.map((drawing) => drawing.page)).toEqual([1, 3]);
    expect(drawings[1]!.shown).toEqual({ width: 300, height: 300 });
    expect(drawings[1]!.items.map((item) => item.type)).toEqual(['path', 'text']);
    // The same fractions are other points on a smaller page.
    expect(pathData((drawings[1]!.items[0] as Shape).steps)).toBe(
      'M 60 60 L 120 60 L 120 90 L 60 90 Z',
    );
  });

  it('refuses nothing, too much, and a page whose size is not known', () => {
    expect(() => drawPages([], sizes, measure)).toThrow(
      'There is nothing to save yet. Add text, a highlight, a drawing or a shape first.',
    );
    const one: Annotation = { id: 'a', page: 1, kind: 'whiteout', mark, color: '#ffffff' };
    expect(() => drawPages(Array<Annotation>(MOST_EDITS + 1).fill(one), sizes, measure)).toThrow(
      'That is more than 2,000 edits. Save this copy, then carry on in it.',
    );
    expect(() => drawPages([{ ...one, page: 2 }], sizes, measure)).toThrow(ToolError);
  });
});

describe('checkDrawings', () => {
  const box: Shape = {
    type: 'path',
    steps: [
      ['M', 0, 0],
      ['L', 5, 5],
    ],
    fill: null,
    stroke: '#111111',
    strokeWidth: 1,
    opacity: 1,
    multiply: false,
  };
  const on = (page: number, ...items: Primitive[]): PageDrawing => ({ page, shown: PAGE, items });

  it('accepts what can be written', () => {
    expect(() => checkDrawings([on(1, box), on(3, box)], 3, 0)).not.toThrow();
  });

  it('refuses nothing to draw', () => {
    expect(() => checkDrawings([], 3, 0)).toThrow('There is nothing to save yet.');
    expect(() => checkDrawings([on(1)], 3, 0)).toThrow('There is nothing to save yet.');
  });

  it('refuses a page the document does not have', () => {
    expect(() => checkDrawings([on(4, box)], 3, 0)).toThrow(
      'Page 4 does not exist: the PDF has 3 pages.',
    );
    expect(() => checkDrawings([on(0, box)], 1, 0)).toThrow(
      'Page 0 does not exist: the PDF has 1 page.',
    );
    expect(() => checkDrawings([on(1.5, box)], 3, 0)).toThrow('Page 1.5 does not exist');
  });

  it('refuses numbers that are not numbers, and a page shown with no size', () => {
    const broken: Shape = { ...box, steps: [['M', 0, NaN]] };
    expect(() => checkDrawings([on(1, broken)], 3, 0)).toThrow('could not be drawn');
    expect(() => checkDrawings([on(1, { ...box, opacity: Infinity })], 3, 0)).toThrow(ToolError);
    expect(() =>
      checkDrawings([{ page: 1, shown: { width: 0, height: 5 }, items: [box] }], 3, 0),
    ).toThrow(ToolError);
    const words: Glyphs = {
      type: 'text',
      text: 'x',
      x: 1,
      y: 2,
      width: 5,
      face: 'sans',
      bold: false,
      size: 0,
      color: '#111111',
      drawn: 'font',
    };
    expect(() => checkDrawings([on(1, words)], 3, 0)).toThrow(ToolError);
  });

  it('refuses a picture that was not handed over, and text still waiting for one', () => {
    const picture: Primitive = { type: 'image', image: 1, x: 0, y: 0, width: 5, height: 5 };
    expect(() => checkDrawings([on(1, picture)], 3, 2)).not.toThrow();
    expect(() => checkDrawings([on(1, picture)], 3, 1)).toThrow(
      'A piece of text is missing its picture. Try saving again.',
    );
    const waiting: Glyphs = {
      type: 'text',
      text: '✓',
      x: 1,
      y: 2,
      width: 5,
      face: 'sans',
      bold: false,
      size: 10,
      color: '#111111',
      drawn: 'image',
    };
    expect(() => checkDrawings([on(1, waiting)], 3, 0)).toThrow('missing its picture');
  });
});

/* ------------------------------------------------------------------------ */

type PageSpec = {
  size?: [number, number];
  rotate?: number;
  crop?: [number, number, number, number];
};

async function document(pages: PageSpec[]): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  for (const [index, spec] of pages.entries()) {
    const page = pdf.addPage(spec.size ?? [600, 800]);
    page.drawText(`Clause ${index + 1} of the agreement`, { x: 60, y: 700, size: 18, font });
    if (spec.rotate) page.setRotation(degrees(spec.rotate));
    if (spec.crop) page.setCropBox(...spec.crop);
  }
  return pdf.save();
}

/** Everything a page's content streams say, decoded, in order. */
function contentOf(page: PDFPage): string {
  const contents = page.node.Contents();
  const parts = contents instanceof PDFArray ? contents.asArray() : [];
  let text = '';
  for (const part of parts) {
    const stream = page.doc.context.lookup(part);
    if (stream instanceof PDFRawStream) {
      text += `${Buffer.from(decodePDFRawStream(stream).decode()).toString('latin1')}\n`;
    }
  }
  return text;
}

type Seen = { text: string; x: number; y: number; angle: number; height: number; font: string };

/**
 * The text pdf.js reads from each page, with where each piece is shown: the
 * reader the site itself uses, working out the page's turn and crop on its own.
 * Positions are in points from the shown page's top left, y downwards.
 */
async function shownText(bytes: Uint8Array): Promise<{ size: Size; items: Seen[] }[]> {
  // eslint-disable-next-line no-restricted-syntax -- the test reads the saved file in Node, with the reader's Node build.
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const pdf = await pdfjs.getDocument({ data: bytes.slice(), useSystemFonts: false }).promise;
  const pages = [];
  for (let number = 1; number <= pdf.numPages; number += 1) {
    const page = await pdf.getPage(number);
    const viewport = page.getViewport({ scale: 1 });
    const content = await page.getTextContent();
    const items: Seen[] = [];
    for (const item of content.items) {
      if (!('str' in item) || item.str.trim() === '') continue;
      const [a, b, , , e, f] = pdfjs.Util.transform(viewport.transform, item.transform) as number[];
      items.push({
        text: item.str,
        x: e!,
        y: f!,
        angle: (Math.atan2(b!, a!) * 180) / Math.PI,
        height: item.height,
        font: (content.styles[item.fontName]?.fontFamily ?? '') as string,
      });
    }
    pages.push({ size: { width: viewport.width, height: viewport.height }, items });
  }
  await pdf.loadingTask.destroy();
  return pages;
}

const words = (over: Partial<Glyphs> = {}): Glyphs => ({
  type: 'text',
  text: 'Approved',
  x: 100,
  y: 150,
  width: 40,
  face: 'sans',
  bold: false,
  size: 14,
  color: '#1d4ed8',
  drawn: 'font',
  ...over,
});

const filled = (
  x: number,
  y: number,
  width: number,
  height: number,
  over: Partial<Shape> = {},
): Shape => ({
  type: 'path',
  steps: [
    ['M', x, y],
    ['L', x + width, y],
    ['L', x + width, y + height],
    ['L', x, y + height],
    ['Z'],
  ],
  fill: '#ffffff',
  stroke: null,
  strokeWidth: 0,
  opacity: 1,
  multiply: false,
  ...over,
});

describe('editPdf', () => {
  it('writes text where it was shown, upright, on pages turned every way and cropped', async () => {
    const specs: PageSpec[] = [
      {},
      { rotate: 90 },
      { rotate: 180, crop: [30, 40, 400, 600] },
      { rotate: 270, crop: [30, 40, 400, 600] },
      { crop: [100, 200, 300, 500] },
      { rotate: 450, crop: [30, 40, 400, 600] },
    ];
    const before = await shownText(await document(specs));
    const drawings = before.map(({ size }, index) => ({
      page: index + 1,
      shown: size,
      items: [
        words({ x: 100, y: 150 }),
        words({ text: 'Low right', x: size.width - 90, y: size.height - 20 }),
      ],
    }));
    const result = await editPdf(await document(specs), drawings);
    expect(result.pages).toBe(6);
    expect(result.hadDigitalSignature).toBe(false);
    const after = await shownText(result.bytes);
    expect(after.map((page) => page.size)).toEqual(before.map((page) => page.size));
    expect(after.map((page) => page.size)).toEqual([
      { width: 600, height: 800 },
      { width: 800, height: 600 },
      { width: 400, height: 600 },
      { width: 600, height: 400 },
      { width: 300, height: 500 },
      { width: 600, height: 400 },
    ]);
    for (const [index, page] of after.entries()) {
      const approved = page.items.find((item) => item.text === 'Approved')!;
      expect(approved, `page ${index + 1}`).toBeDefined();
      expect(approved.x).toBeCloseTo(100, 3);
      expect(approved.y).toBeCloseTo(150, 3);
      // Upright as the page is shown, whatever way the file turns it.
      expect(Math.abs(approved.angle)).toBeLessThan(1e-6);
      expect(approved.height).toBeCloseTo(14, 6);
      const low = page.items.find((item) => item.text === 'Low right')!;
      expect(low.x).toBeCloseTo(page.size.width - 90, 3);
      expect(low.y).toBeCloseTo(page.size.height - 20, 3);
    }
  });

  it('keeps every page and everything that was on them', async () => {
    const source = await document([{}, { rotate: 90 }, {}]);
    const original = await shownText(source);
    const result = await editPdf(source, [
      { page: 2, shown: { width: 800, height: 600 }, items: [words()] },
    ]);
    const after = await shownText(result.bytes);
    expect(after).toHaveLength(3);
    expect(result.pages).toBe(1);
    for (const [index, page] of original.entries()) {
      const kept = after[index]!.items.filter((item) => item.text.startsWith('Clause'));
      expect(kept).toEqual(page.items);
    }
    // Pages without an edit are byte for byte what they were: one content stream each.
    const saved = await PDFDocument.load(result.bytes);
    const untouched = await PDFDocument.load(source);
    expect(contentOf(saved.getPage(0))).toBe(contentOf(untouched.getPage(0)));
    expect(contentOf(saved.getPage(2))).toBe(contentOf(untouched.getPage(2)));
    expect(saved.getPage(1).getRotation().angle).toBe(90);
  });

  it('writes each face and weight with its own standard font', async () => {
    const faces = [
      ['sans', false, 'Helvetica'],
      ['sans', true, 'Helvetica-Bold'],
      ['serif', false, 'Times-Roman'],
      ['serif', true, 'Times-Bold'],
      ['mono', false, 'Courier'],
      ['mono', true, 'Courier-Bold'],
    ] as const;
    const items = faces.map(([face, bold], row) =>
      words({ text: `Sample${row}`, face, bold, x: 50, y: 100 + row * 30 }),
    );
    const result = await editPdf(await document([{}]), [{ page: 1, shown: PAGE, items }]);
    const saved = await PDFDocument.load(result.bytes);
    const fonts = saved.getPage(0).node.Resources()!.lookup(PDFName.of('Font'), PDFDict);
    const named = fonts
      .entries()
      .map(([, ref]) => saved.context.lookup(ref, PDFDict).get(PDFName.of('BaseFont'))?.toString());
    expect(new Set(named)).toEqual(
      new Set(['/Helvetica', ...faces.map(([, , name]) => `/${name}`)]),
    );
    // Standard fonts are named, not embedded: the file gains no font program.
    for (const [, ref] of fonts.entries()) {
      expect(saved.context.lookup(ref, PDFDict).has(PDFName.of('FontDescriptor'))).toBe(false);
    }
    const [page] = await shownText(result.bytes);
    expect(
      page!.items.filter((item) => item.text.startsWith('Sample')).map((item) => item.text),
    ).toEqual(faces.map((_, row) => `Sample${row}`));
  });

  it('writes the characters the standard fonts have as text a reader can select', async () => {
    const text = 'Zoë’s “naïve” café — €5 ± ½';
    const result = await editPdf(await document([{}]), [
      { page: 1, shown: PAGE, items: [words({ text, face: 'serif', x: 61, y: 300 })] },
    ]);
    const [page] = await shownText(result.bytes);
    expect(page!.items.find((item) => Math.abs(item.x - 61) < 0.01)?.text).toBe(text);
  });

  it('draws shapes as vector paths in the shown page’s own coordinates', async () => {
    const result = await editPdf(await document([{ rotate: 90, crop: [30, 40, 400, 600] }]), [
      {
        page: 1,
        shown: { width: 600, height: 400 },
        items: [
          filled(62, 82, 296, 196, { fill: null, stroke: '#d92d20', strokeWidth: 4 }),
          filled(10, 20, 30, 40, { fill: '#fde68a', stroke: '#111111', strokeWidth: 2 }),
        ],
      },
    ]);
    const saved = await PDFDocument.load(result.bytes);
    const content = contentOf(saved.getPage(0));
    // The page's own content is closed off, then one transformation makes the shown page the
    // coordinate system: across is up the file's page, up is towards its left edge.
    expect(content).toMatch(/q\s+0 1 -1 0 430 40 cm\s+1 J\s+1 j\s/);
    // pdf-lib reads the path from the shown page's top left, y downwards.
    expect(content).toContain('1 0 0 1 0 400 cm');
    expect(content).toMatch(/62 82 m\s+358 82 l\s+358 278 l\s+62 278 l\s+h/);
    expect(content).toMatch(/0\.85\S* 0\.17\S* 0\.12\S* RG\s+4 w/);
    expect(content).toMatch(/10 20 m[\s\S]*?\bB\b/);
    // No picture was needed for any of it.
    const pictures = saved.getPage(0).node.Resources()!.lookupMaybe(PDFName.of('XObject'), PDFDict);
    expect(pictures?.entries() ?? []).toEqual([]);
  });

  it('lays a highlight on as a see-through fill that darkens what is under it', async () => {
    const result = await editPdf(await document([{}]), [
      {
        page: 1,
        shown: PAGE,
        items: [
          filled(60, 80, 300, 20, {
            fill: HIGHLIGHTS.yellow,
            opacity: HIGHLIGHT_OPACITY,
            multiply: true,
          }),
          filled(60, 120, 300, 20),
        ],
      },
    ]);
    const saved = await PDFDocument.load(result.bytes);
    const states = saved.getPage(0).node.Resources()!.lookup(PDFName.of('ExtGState'), PDFDict);
    const entries = states.entries().map(([, value]) => saved.context.lookup(value, PDFDict));
    // One graphics state, for the highlight; the solid cover needs none.
    expect(entries).toHaveLength(1);
    expect(entries[0]!.get(PDFName.of('BM'))?.toString()).toBe('/Multiply');
    expect(entries[0]!.get(PDFName.of('ca'))?.toString()).toBe('0.45');
    const content = contentOf(saved.getPage(0));
    expect(content.match(/\/GS\S* gs/g)).toHaveLength(1);
    expect(content).toMatch(/1 0\.83\S* 0 rg/);
  });

  it('draws edits in the order they were made, so text typed over a cover shows', async () => {
    const result = await editPdf(await document([{}]), [
      { page: 1, shown: PAGE, items: [filled(90, 130, 200, 30), words({ text: 'Corrected' })] },
    ]);
    const content = contentOf((await PDFDocument.load(result.bytes)).getPage(0));
    const cover = content.indexOf('90 130 m');
    const typed = content.indexOf('BT', cover);
    expect(cover).toBeGreaterThan(content.indexOf('Tj'));
    expect(typed).toBeGreaterThan(cover);
    // Everything added sits inside one saved state, opened after the page's own was closed.
    expect(content.trimEnd().endsWith('Q')).toBe(true);
  });

  it('places a picture for a run the fonts cannot write, storing each picture once', async () => {
    const tick: Primitive = { type: 'image', image: 0, x: 100, y: 141, width: 20, height: 12 };
    const result = await editPdf(
      await document([{}, { rotate: 180 }]),
      [
        { page: 1, shown: PAGE, items: [tick, { ...tick, x: 300 }] },
        { page: 2, shown: PAGE, items: [tick] },
      ],
      [png(4, 2)],
    );
    const saved = await PDFDocument.load(result.bytes);
    const images = saved.context
      .enumerateIndirectObjects()
      .filter(
        ([, object]) =>
          object instanceof PDFRawStream &&
          object.dict.get(PDFName.of('Subtype')) === PDFName.of('Image'),
      );
    // One picture and its transparency mask, however many times it is drawn.
    expect(images.length).toBeLessThanOrEqual(2);
    const content = contentOf(saved.getPage(0));
    expect(content.match(/Do/g)).toHaveLength(2);
    // Its bottom edge, counted up from the foot of the shown page: 800 - 141 - 12.
    expect(content).toContain('1 0 0 1 100 647 cm');
    expect(content).toContain('20 0 0 12 0 0 cm');
  });

  it('scales to a page measured in other units than the file’s', async () => {
    const result = await editPdf(await document([{}]), [
      { page: 1, shown: { width: 300, height: 400 }, items: [words({ x: 50, y: 75, size: 7 })] },
    ]);
    const [page] = await shownText(result.bytes);
    const approved = page!.items.find((item) => item.text === 'Approved')!;
    expect(approved.x).toBeCloseTo(100, 3);
    expect(approved.y).toBeCloseTo(150, 3);
    expect(approved.height).toBeCloseTo(14, 6);
  });

  it('does not carry an edit onto a page that shares its content with the edited one', async () => {
    const pdf = await PDFDocument.create();
    const font = await pdf.embedFont(StandardFonts.Helvetica);
    const first = pdf.addPage([600, 800]);
    first.drawText('Shared body', { x: 60, y: 700, size: 18, font });
    const second = pdf.addPage([600, 800]);
    // Both pages point at one contents array, as some generators write repeated pages.
    const contents = pdf.context.register(first.node.Contents() as PDFArray);
    first.node.set(PDFName.of('Contents'), contents);
    second.node.set(PDFName.of('Contents'), contents);
    second.node.set(PDFName.of('Resources'), first.node.Resources()!);
    const result = await editPdf(await pdf.save(), [{ page: 1, shown: PAGE, items: [words()] }]);
    const pages = await shownText(result.bytes);
    expect(pages[0]!.items.map((item) => item.text)).toEqual(['Shared body', 'Approved']);
    expect(pages[1]!.items.map((item) => item.text)).toEqual(['Shared body']);
  });

  it('is not moved by a transformation the page left open', async () => {
    const pdf = await PDFDocument.create();
    const page = pdf.addPage([600, 800]);
    // A content stream that scales and shifts everything after it, and never restores.
    const stream = pdf.context.register(pdf.context.stream('2 0 0 2 50 50 cm\n'));
    page.node.set(PDFName.of('Contents'), pdf.context.obj([stream]));
    const result = await editPdf(await pdf.save(), [{ page: 1, shown: PAGE, items: [words()] }]);
    const [seen] = await shownText(result.bytes);
    expect(seen!.items[0]!.x).toBeCloseTo(100, 3);
    expect(seen!.items[0]!.y).toBeCloseTo(150, 3);
    expect(seen!.items[0]!.height).toBeCloseTo(14, 6);
  });

  it('says when the file carried a digital signature the copy can no longer prove', async () => {
    const pdf = await PDFDocument.load(await document([{}]));
    pdf.catalog.set(PDFName.of('AcroForm'), pdf.context.obj({ SigFlags: 3, Fields: [] }));
    const signed = await editPdf(await pdf.save(), [{ page: 1, shown: PAGE, items: [words()] }]);
    expect(signed.hadDigitalSignature).toBe(true);
    pdf.catalog.set(PDFName.of('AcroForm'), pdf.context.obj({ SigFlags: 2, Fields: [] }));
    const unsigned = await editPdf(await pdf.save(), [{ page: 1, shown: PAGE, items: [words()] }]);
    expect(unsigned.hadDigitalSignature).toBe(false);
  });

  it('skips what draws nothing, and counts only pages that were drawn on', async () => {
    const empty: Shape = { ...filled(0, 0, 5, 5), fill: null, stroke: null };
    const result = await editPdf(await document([{}, {}]), [
      { page: 1, shown: PAGE, items: [empty, words({ text: '   ' }), { ...empty, steps: [] }] },
      { page: 2, shown: PAGE, items: [] },
      { page: 2, shown: PAGE, items: [words()] },
    ]);
    const pages = await shownText(result.bytes);
    expect(pages[0]!.items.map((item) => item.text)).toEqual(['Clause 1 of the agreement']);
    expect(pages[1]!.items.map((item) => item.text)).toEqual([
      'Clause 2 of the agreement',
      'Approved',
    ]);
  });

  it('refuses what cannot be written, in words', async () => {
    const source = await document([{}]);
    await expect(editPdf(source, [])).rejects.toThrow('There is nothing to save yet.');
    await expect(editPdf(source, [{ page: 2, shown: PAGE, items: [words()] }])).rejects.toThrow(
      'Page 2 does not exist: the PDF has 1 page.',
    );
    await expect(
      editPdf(source, [{ page: 1, shown: PAGE, items: [words({ color: 'blue' })] }]),
    ).rejects.toThrow('“blue” is not a colour this tool can use.');
    // A character the standard fonts lack must have been made a picture before this point.
    await expect(
      editPdf(source, [{ page: 1, shown: PAGE, items: [words({ text: 'Привет' })] }]),
    ).rejects.toThrow('One of the edits could not be drawn. Remove it and try again.');
    await expect(
      editPdf(new Uint8Array([1, 2, 3]), [{ page: 1, shown: PAGE, items: [words()] }]),
    ).rejects.toThrow(ToolError);
  });

  it('stops when asked', async () => {
    const stopped = new AbortController();
    stopped.abort();
    await expect(
      editPdf(await document([{}]), [{ page: 1, shown: PAGE, items: [words()] }], [], {
        signal: stopped.signal,
      }),
    ).rejects.toMatchObject({ name: 'AbortError' });
  });
});

describe('from an edit to the saved file', () => {
  it('ends each wrapped line in the file where the layout said it would', async () => {
    const size = { width: 612, height: 792 };
    const note = fitText(
      text({
        face: 'sans',
        size: 12,
        auto: false,
        text: 'The quick brown fox jumps over the lazy dog and keeps on running.',
        mark: { x: 0.2, y: 0.3, width: 150 / 612, height: 0.1 },
      }),
      size,
      measure,
    );
    const laid = glyphs(drawingOf(note, size, measure));
    expect(laid.length).toBeGreaterThan(2);
    const result = await editPdf(await document([{ size: [612, 792] }]), [
      { page: 1, shown: size, items: laid },
    ]);
    const [page] = await shownText(result.bytes);
    const written = page!.items.filter((item) => !item.text.startsWith('Clause'));
    expect(written.map((item) => item.text)).toEqual(laid.map((run) => run.text));
    for (const [index, run] of laid.entries()) {
      expect(written[index]!.x).toBeCloseTo(run.x, 3);
      expect(written[index]!.y).toBeCloseTo(run.y, 3);
    }
    // The reader measures each line as wide as the layout did: the two agree to a hair.
    // eslint-disable-next-line no-restricted-syntax -- the test reads the saved file in Node, with the reader's Node build.
    const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
    const pdf = await pdfjs.getDocument({ data: result.bytes.slice(), useSystemFonts: false })
      .promise;
    const content = await (await pdf.getPage(1)).getTextContent();
    const widths = content.items.flatMap((item) =>
      'str' in item && !item.str.startsWith('Clause') && item.str.trim() ? [item.width] : [],
    );
    await pdf.loadingTask.destroy();
    for (const [index, run] of laid.entries()) expect(widths[index]).toBeCloseTo(run.width, 2);
  });

  it('writes every kind of edit, on a turned page, in one pass', async () => {
    const size = { width: 800, height: 600 };
    const mark: Mark = { x: 0.1, y: 0.1, width: 0.3, height: 0.2 };
    const edits: Annotation[] = [
      { id: 'w', page: 1, kind: 'whiteout', mark, color: '#ffffff' },
      fitText(
        text({ id: 't', text: 'Typed over', mark: { ...mark, x: 0.12, y: 0.12 } }),
        size,
        measure,
      ),
      { id: 'h', page: 1, kind: 'highlight', mark: { ...mark, y: 0.4 }, color: 'green' },
      {
        id: 'r',
        page: 1,
        kind: 'rect',
        mark: { ...mark, x: 0.5 },
        color: '#d92d20',
        width: 3,
        fill: '#fde68a',
      },
      {
        id: 'e',
        page: 1,
        kind: 'ellipse',
        mark: { ...mark, x: 0.5, y: 0.4 },
        color: '#1d4ed8',
        width: 2,
        fill: null,
      },
      {
        id: 'i',
        page: 1,
        kind: 'ink',
        mark: { ...mark, y: 0.7 },
        points: [
          { x: 0, y: 0 },
          { x: 0.5, y: 1 },
          { x: 1, y: 0 },
        ],
        color: '#111111',
        width: 2,
      },
      {
        ...(draftSegment(
          'arrow',
          { x: 0.5, y: 0.8 },
          { x: 0.9, y: 0.9 },
          size,
          options,
        ) as Segment),
        id: 'a',
        page: 1,
      },
      {
        ...(draftSegment('line', { x: 0.5, y: 0.9 }, { x: 0.9, y: 0.8 }, size, options) as Segment),
        id: 'l',
        page: 1,
      },
    ];
    const drawings = drawPages(edits, new Map([[1, size]]), measure);
    expect(drawings[0]!.items).toHaveLength(9);
    const result = await editPdf(await document([{ rotate: 90 }]), drawings);
    const saved = await PDFDocument.load(result.bytes);
    const content = contentOf(saved.getPage(0));
    // Seven filled or stroked paths besides the text: cover, highlight, two outlines, the
    // drawn line, the arrow's shaft and head, and the line.
    expect(content.match(/\bh\s+f\b|\bB\b|\bS\b|\bf\b/g)!.length).toBeGreaterThanOrEqual(8);
    expect(content.match(/ c\s/g)!.length).toBeGreaterThanOrEqual(5);
    const [page] = await shownText(result.bytes);
    const typed = page!.items.find((item) => item.text === 'Typed over')!;
    expect(typed.x).toBeCloseTo(0.12 * 800 + TEXT_PAD.x, 3);
    expect(typed.y).toBeCloseTo(0.12 * 600 + TEXT_PAD.y + 8.7, 3);
    expect(Math.abs(typed.angle)).toBeLessThan(1e-6);
  });
});
