import { describe, expect, it } from 'vitest';
import { addSource, emptyPages, livePages, removeEntries } from '@/engines/pdf-pages';
import { ToolError } from '@/lib/errors';
import {
  blankPages,
  closestKept,
  failedPages,
  inkText,
  isBlank,
  markPicks,
  measureInk,
  NOISE_MARGIN,
  pageRanges,
  removalNote,
  removalPlan,
  renderSize,
  RENDER_SIDE,
  type InkMeasure,
  type PageScan,
} from './logic';
import { fields } from './options';

type Rgba = [number, number, number, number];
const WHITE: Rgba = [255, 255, 255, 255];
const BLACK: Rgba = [0, 0, 0, 255];

/** A page of pixels, filled, with rectangles painted on it. */
function page(
  width: number,
  height: number,
  fill: Rgba = WHITE,
  ...marks: { x: number; y: number; w: number; h: number; color: Rgba; every?: number }[]
): Uint8ClampedArray {
  const pixels = new Uint8ClampedArray(width * height * 4);
  for (let at = 0; at < width * height; at += 1) pixels.set(fill, at * 4);
  for (const mark of marks) {
    for (let y = mark.y; y < mark.y + mark.h; y += 1) {
      for (let x = mark.x; x < mark.x + mark.w; x += 1) {
        if ((y * width + x) % (mark.every ?? 1) === 0) pixels.set(mark.color, (y * width + x) * 4);
      }
    }
  }
  return pixels;
}

const DEFAULT = fields.threshold.default; // the slider's starting value, in per cent

/** An A4 page drawn RENDER_SIDE pixels tall, as the scan draws it. */
const A4_WIDTH = 354;
const A4_HEIGHT = RENDER_SIDE;

// What pdf.js draws at this size, measured on real renders of A4 pages: the word "OK" or "No."
// in 10 pt Helvetica marks 24 to 25 pixels darker than 215; a 40-character line of #999 grey
// 10 pt text has no pixel darker than about 194, its strokes being thinner than a pixel.
describe('measureInk: what a page drawn at RENDER_SIDE shows', () => {
  it('a page carrying one short word is not blank at the default setting', () => {
    const word = { x: 40, y: 30, w: 5, h: 5, color: BLACK };
    const measure = measureInk(page(A4_WIDTH, A4_HEIGHT, WHITE, word), A4_WIDTH, A4_HEIGHT);
    expect(measure.ink).toBeCloseTo(25 / (A4_WIDTH * A4_HEIGHT), 12);
    expect(isBlank(measure, DEFAULT)).toBe(false);
  });

  it('a line of mid-grey text is ink, though no pixel of it reaches its full grey', () => {
    const line = { x: 40, y: 30, w: 200, h: 4, color: [194, 194, 194, 255] as Rgba, every: 2 };
    const measure = measureInk(page(A4_WIDTH, A4_HEIGHT, WHITE, line), A4_WIDTH, A4_HEIGHT);
    expect(measure.ink).toBeGreaterThan(0);
    expect(isBlank(measure, DEFAULT)).toBe(false);
  });

  it('a few specks of dust on a scanned page still leave it blank at the default', () => {
    const paper: Rgba = [234, 232, 228, 255];
    const specks = Array.from({ length: 12 }, (_, index) => ({
      x: 20 + index * 25,
      y: 40 + index * 35,
      w: 1,
      h: 1,
      color: [70, 70, 70, 255] as Rgba,
    }));
    const showThrough = {
      x: 30,
      y: 60,
      w: 280,
      h: 380,
      color: [212, 210, 206, 255] as Rgba,
      every: 5,
    };
    const measure = measureInk(
      page(A4_WIDTH, A4_HEIGHT, paper, showThrough, ...specks),
      A4_WIDTH,
      A4_HEIGHT,
    );
    expect(measure.paper).toEqual({ r: 234, g: 232, b: 228 });
    expect(measure.ink).toBeCloseTo(12 / (A4_WIDTH * A4_HEIGHT), 12);
    expect(isBlank(measure, DEFAULT)).toBe(true);
  });
});

describe('measureInk: known pages', () => {
  it('a white page has no ink and is blank', () => {
    const measure = measureInk(page(200, 300), 200, 300);
    expect(measure).toEqual({ ink: 0, background: 'paper', paper: { r: 255, g: 255, b: 255 } });
    expect(isBlank(measure, DEFAULT)).toBe(true);
    expect(isBlank(measure, 0)).toBe(true);
  });

  it('a page with one full stop is nearly blank: blank at the default, not at zero', () => {
    const measure = measureInk(
      page(200, 300, WHITE, { x: 90, y: 200, w: 2, h: 2, color: BLACK }),
      200,
      300,
    );
    expect(measure.ink).toBeCloseTo(4 / 60_000, 12);
    expect(isBlank(measure, DEFAULT)).toBe(true);
    expect(isBlank(measure, 0)).toBe(false);
  });

  it('a page with only a header line is not blank at the default', () => {
    // 160 × 6 pixels of text, about a third of them inked: 320 of 60,000 = 0.53 %.
    const header = { x: 20, y: 10, w: 160, h: 6, color: BLACK, every: 3 };
    const measure = measureInk(page(200, 300, WHITE, header), 200, 300);
    expect(measure.ink).toBeCloseTo(320 / 60_000, 12);
    expect(isBlank(measure, DEFAULT)).toBe(false);
    expect(isBlank(measure, 1)).toBe(true);
  });

  it('light grey scanner noise is not ink', () => {
    const noise = { x: 0, y: 0, w: 200, h: 300, color: [228, 226, 224, 255] as Rgba, every: 7 };
    const measure = measureInk(page(200, 300, WHITE, noise), 200, 300);
    expect(measure.ink).toBe(0);
    expect(isBlank(measure, 0)).toBe(true);
  });

  it('a black page has a dark background and is never blank', () => {
    const measure = measureInk(page(50, 50, BLACK), 50, 50);
    expect(measure.background).toBe('dark');
    expect(measure.ink).toBe(0);
    expect(isBlank(measure, 1)).toBe(false);
  });

  it('a strongly coloured page is never blank; a pale tint still reads as paper', () => {
    const blue = measureInk(page(50, 50, [32, 96, 192, 255]), 50, 50);
    expect(blue.background).toBe('dark');
    const yellow = measureInk(page(50, 50, [255, 220, 40, 255]), 50, 50);
    expect(yellow.background).toBe('coloured');
    expect(isBlank(yellow, 1)).toBe(false);
    const cream = measureInk(page(50, 50, [246, 240, 222, 255]), 50, 50);
    expect(cream.background).toBe('paper');
    expect(isBlank(cream, 0)).toBe(true);
  });

  it('a page with only a faint watermark counts as blank', () => {
    const watermark = { x: 20, y: 100, w: 160, h: 80, color: [215, 215, 215, 255] as Rgba };
    const measure = measureInk(page(200, 300, WHITE, watermark), 200, 300);
    expect(measure.ink).toBe(0);
    expect(isBlank(measure, DEFAULT)).toBe(true);
  });

  it('a transparent page is laid over white paper and is blank', () => {
    const measure = measureInk(page(40, 40, [0, 0, 0, 0]), 40, 40);
    expect(measure).toEqual({ ink: 0, background: 'paper', paper: { r: 255, g: 255, b: 255 } });
  });

  it('half-transparent black counts as ink; a whisper of it does not', () => {
    const half = measureInk(
      page(10, 10, WHITE, { x: 0, y: 0, w: 5, h: 1, color: [0, 0, 0, 128] }),
      10,
      10,
    );
    expect(half.ink).toBeCloseTo(5 / 100, 12);
    const whisper = measureInk(
      page(10, 10, WHITE, { x: 0, y: 0, w: 5, h: 1, color: [0, 0, 0, 40] }),
      10,
      10,
    );
    expect(whisper.ink).toBe(0);
  });

  it('white text on white paper draws nothing, so the page is blank', () => {
    const text = { x: 20, y: 10, w: 160, h: 6, color: WHITE, every: 3 };
    expect(isBlank(measureInk(page(200, 300, WHITE, text), 200, 300), 0)).toBe(true);
  });

  it('strong colour on paper is ink, even when it is light', () => {
    const highlight = { x: 0, y: 0, w: 10, h: 2, color: [255, 255, 0, 255] as Rgba };
    expect(measureInk(page(10, 10, WHITE, highlight), 10, 10).ink).toBeCloseTo(0.2, 12);
  });

  it('measures against grey paper, not against white', () => {
    const grey: Rgba = [200, 200, 200, 255];
    const text = { x: 0, y: 0, w: 10, h: 1, color: [30, 30, 30, 255] as Rgba };
    const measure = measureInk(page(10, 10, grey, text), 10, 10);
    expect(measure.paper).toEqual({ r: 200, g: 200, b: 200 });
    expect(measure.background).toBe('paper');
    expect(measure.ink).toBeCloseTo(0.1, 12);
  });

  it('draws the line exactly at the noise margin', () => {
    const at = 255 - NOISE_MARGIN;
    const onMargin = measureInk(
      page(4, 1, WHITE, { x: 0, y: 0, w: 1, h: 1, color: [at, at, at, 255] }),
      4,
      1,
    );
    expect(onMargin.ink).toBe(0);
    const past = measureInk(
      page(4, 1, WHITE, { x: 0, y: 0, w: 1, h: 1, color: [at - 1, at, at, 255] }),
      4,
      1,
    );
    expect(past.ink).toBe(0.25);
  });

  it('a page that is mostly text measures its share of ink', () => {
    const measure = measureInk(
      page(10, 10, WHITE, { x: 0, y: 0, w: 10, h: 4, color: BLACK }),
      10,
      10,
    );
    expect(measure.ink).toBeCloseTo(0.4, 12);
    expect(measure.background).toBe('paper');
  });

  it('refuses pixel data that does not fit the size', () => {
    expect(() => measureInk(new Uint8ClampedArray(0), 0, 10)).toThrow(RangeError);
    expect(() => measureInk(new Uint8ClampedArray(12), 2, 2)).toThrow(RangeError);
    expect(() => measureInk(new Uint8ClampedArray(16), 1.5, 2)).toThrow(RangeError);
  });

  it('measures a full-size page quickly', () => {
    const big = page(RENDER_SIDE, RENDER_SIDE, WHITE, {
      x: 0,
      y: 0,
      w: RENDER_SIDE,
      h: 50,
      color: BLACK,
    });
    const started = performance.now();
    expect(measureInk(big, RENDER_SIDE, RENDER_SIDE).ink).toBeCloseTo(0.1, 12);
    expect(performance.now() - started).toBeLessThan(500);
  });
});

describe('renderSize', () => {
  it('draws the longer side RENDER_SIDE pixels long, either way up', () => {
    expect(renderSize(595.28, 841.89)).toEqual({ width: 354, height: 500, scale: 500 / 841.89 });
    expect(renderSize(842, 595)).toMatchObject({ width: 500, height: 353 });
  });

  it('keeps at least one pixel and survives nonsense sizes', () => {
    expect(renderSize(1, 10_000)).toMatchObject({ width: 1, height: 500 });
    expect(renderSize(0, 0)).toEqual({ width: 1, height: 1, scale: 1 });
    expect(renderSize(Number.NaN, 5)).toEqual({ width: 1, height: 1, scale: 1 });
  });
});

const paper = (ink: number): InkMeasure => ({
  ink,
  background: 'paper',
  paper: { r: 255, g: 255, b: 255 },
});
const scans: PageScan[] = [
  { pageIndex: 0, measure: paper(0.02) },
  { pageIndex: 1, measure: paper(0) },
  { pageIndex: 2, measure: paper(0.0004) },
  { pageIndex: 3, failed: true },
  { pageIndex: 4, measure: { ...paper(0), background: 'dark' } },
  { pageIndex: 5, measure: paper(0.0006) },
];

describe('picking pages', () => {
  const AT = 0.05; // a threshold between the measures below, in per cent
  it('picks paper pages at or under the threshold, in page order', () => {
    expect(blankPages(scans, AT)).toEqual([1, 2]);
    expect(blankPages(scans, 0)).toEqual([1]);
    expect(blankPages(scans, 0.06)).toEqual([1, 2, 5]);
    // Steps of the slider are not lost to floating point: 0.06 % of a page is 0.0006.
    expect(isBlank(paper(0.07 / 100), 0.07)).toBe(true);
  });

  it('never picks a page that could not be drawn, or one with a background', () => {
    expect(blankPages(scans, 100)).toEqual([0, 1, 2, 5]);
    expect(failedPages(scans)).toEqual([3]);
  });

  it('lists the kept pages closest to blank, backgrounds last', () => {
    expect(closestKept(scans, AT, 5)).toEqual([5, 0, 4]);
    expect(closestKept(scans, AT, 1)).toEqual([5]);
    expect(closestKept(scans, AT, 0)).toEqual([]);
  });

  it('has nothing to pick in an empty scan', () => {
    expect(blankPages([], AT)).toEqual([]);
  });
});

describe('marking and saving', () => {
  const list = addSource(emptyPages(), 'a', 6);

  it('marks exactly the picks, replacing earlier marks', () => {
    const first = markPicks(list, [1, 2]);
    expect(first.pages.map((entry) => entry.removed)).toEqual([
      false,
      true,
      true,
      false,
      false,
      false,
    ]);
    const again = markPicks(removeEntries(first, [first.pages[5]!.id]), [2]);
    expect(again.pages.map((entry) => entry.removed)).toEqual([
      false,
      false,
      true,
      false,
      false,
      false,
    ]);
    expect(markPicks(list, []).pages.every((entry) => !entry.removed)).toBe(true);
  });

  it('writes the kept pages in the file’s order under a new name', () => {
    const marked = markPicks(list, [1, 4]);
    const plan = removalPlan(marked, 'Scan 2024.PDF');
    expect(plan.files[0]?.name).toBe('Scan 2024-blank-pages-removed.pdf');
    expect(plan.files[0]?.pages.map((entry) => entry.pageIndex)).toEqual([0, 2, 3, 5]);
    expect(plan.files[0]?.pages).toEqual(livePages(marked));
  });

  it('refuses to save with nothing marked, or with everything marked', () => {
    expect(() => removalPlan(list, 'a.pdf')).toThrow(ToolError);
    expect(() => removalPlan(list, 'a.pdf')).toThrow('No page is marked for removal.');
    expect(() => removalPlan(markPicks(list, [0, 1, 2, 3, 4, 5]), 'a.pdf')).toThrow(
      'Every page is marked for removal.',
    );
  });

  it('says how many pages go and which', () => {
    expect(removalNote(list)).toBeUndefined();
    expect(removalNote(markPicks(list, [1]))).toBe('Removes 1 page of 6: 2.');
    expect(removalNote(markPicks(list, [0, 1, 2, 4]))).toBe('Removes 4 pages of 6: 1-3, 5.');
  });
});

describe('words', () => {
  it('writes ink shares as per cent', () => {
    expect(inkText(0)).toBe('0 %');
    expect(inkText(0.00004)).toBe('under 0.01 %');
    expect(inkText(0.0004)).toBe('0.04 %');
    expect(inkText(0.12345)).toBe('12.35 %');
    expect(inkText(1)).toBe('100.00 %');
  });

  it('writes page numbers as short ranges and counts what is left out', () => {
    expect(pageRanges([])).toBe('');
    expect(pageRanges([9, 2, 3, 2])).toBe('2, 3, 9');
    expect(pageRanges([1, 2, 3, 7, 8, 9, 10, 20])).toBe('1-3, 7-10, 20');
    expect(pageRanges([1, 3, 5, 7, 9, 11], 3)).toBe('1, 3, 5 and 3 more');
    expect(pageRanges([1, 3, 10, 11, 12, 13], 2)).toBe('1, 3 and 4 more');
  });
});

describe('what the page says the measure ignores', () => {
  it('claims only light show-through, and warns that scanner-lid edges and punch holes count', async () => {
    const meta = (await import('./meta')).default;
    const copy = [...(meta.howItWorks ?? []), ...meta.faq.map((each) => each.a)].join('\n');
    expect(copy).not.toMatch(/specks, show-through and pale watermarks/);
    expect(copy).toMatch(/light show-through/);
    expect(copy).toMatch(/scanner lid/);
    expect(copy).toMatch(/punch holes/);
  });
});
