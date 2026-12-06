import { describe, expect, it } from 'vitest';
import {
  checkGap,
  checkOutputBytes,
  checkWidth,
  choosePages,
  imageName,
  longReport,
  MAX_GAP,
  MAX_OUTPUT_BYTES,
  MAX_PAGES,
  MAX_WIDTH,
  maxHeightFor,
  MIN_WIDTH,
  pageList,
  partName,
  planLongImage,
  shownSize,
  zipName,
  type CanvasLimits,
  type PageBox,
} from './logic';
import { fields } from './options';
import { s } from './strings';

const DESKTOP: CanvasLimits = { maxPixels: 100_000_000, maxSide: 16_384 };
const IPHONE: CanvasLimits = { maxPixels: 4096 * 4096, maxSide: 16_384 };

const letter = (index: number, rotation = 0): PageBox => ({
  index,
  width: 612,
  height: 792,
  rotation,
});

function pages(count: number, make = letter): PageBox[] {
  return Array.from({ length: count }, (_, index) => make(index));
}

describe('choosePages', () => {
  it('takes every page for an empty selection, or what was typed', () => {
    expect(choosePages('', 3)).toEqual([0, 1, 2]);
    expect(choosePages(' 2-3 ', 3)).toEqual([1, 2]);
    expect(choosePages('odd', 5)).toEqual([0, 2, 4]);
    expect(choosePages('3-1', 3)).toEqual([2, 1, 0]);
  });

  it('refuses no pages and too many', () => {
    expect(() => choosePages('', 0)).toThrow(s.noPages);
    expect(() => choosePages('', Number.NaN)).toThrow(s.noPages);
    expect(choosePages('', MAX_PAGES)).toHaveLength(MAX_PAGES);
    expect(() => choosePages('', MAX_PAGES + 1)).toThrow(s.tooManyPages(MAX_PAGES + 1, MAX_PAGES));
    expect(() => choosePages('all', 5000)).toThrow(s.tooManyPages(5000, MAX_PAGES));
  });

  it('passes the page-range grammar’s own errors through', () => {
    expect(() => choosePages('7', 3)).toThrow(/7/);
    expect(() => choosePages('abc', 3)).toThrow(/abc/);
  });
});

describe('shownSize', () => {
  it('swaps width and height for a quarter turn either way', () => {
    expect(shownSize(letter(0, 90))).toEqual({ width: 792, height: 612 });
    expect(shownSize(letter(0, 270))).toEqual({ width: 792, height: 612 });
    expect(shownSize(letter(0, -90))).toEqual({ width: 792, height: 612 });
    expect(shownSize(letter(0, 180))).toEqual({ width: 612, height: 792 });
    expect(shownSize(letter(0, 450))).toEqual({ width: 792, height: 612 });
  });

  it('treats a rotation that is not a number as none', () => {
    expect(shownSize(letter(0, Number.NaN))).toEqual({ width: 612, height: 792 });
  });

  it('refuses zero, negative and non-numeric sizes, naming the page', () => {
    for (const [width, height] of [
      [0, 792],
      [612, 0],
      [-612, 792],
      [Number.NaN, 792],
      [612, Number.POSITIVE_INFINITY],
    ] as const) {
      expect(() => shownSize({ index: 4, width, height, rotation: 0 })).toThrow(s.pageHasNoSize(5));
    }
  });
});

describe('options', () => {
  it('match the limits the logic enforces', () => {
    expect(fields.width).toMatchObject({ min: MIN_WIDTH, max: MAX_WIDTH });
    expect(fields.gap).toMatchObject({ min: 0, max: MAX_GAP });
  });

  it('refuse widths and gaps out of range or not whole', () => {
    expect(checkWidth(1080)).toBe(1080);
    for (const bad of [
      MIN_WIDTH - 1,
      MAX_WIDTH + 1,
      1080.5,
      Number.NaN,
      Number.POSITIVE_INFINITY,
    ]) {
      expect(() => checkWidth(bad)).toThrow(s.badWidth(MIN_WIDTH, MAX_WIDTH));
    }
    expect(checkGap(0)).toBe(0);
    for (const bad of [-1, MAX_GAP + 1, 2.5, Number.NaN]) {
      expect(() => checkGap(bad)).toThrow(s.badGap(MAX_GAP));
    }
  });
});

describe('maxHeightFor', () => {
  it('is the side limit where the area allows more', () => {
    expect(maxHeightFor(1080, DESKTOP)).toBe(16_384);
  });

  it('is the area over the width where that is lower (iPhone: 4096 × 4096)', () => {
    expect(maxHeightFor(1080, IPHONE)).toBe(15_534);
    expect(maxHeightFor(4096, IPHONE)).toBe(4096);
    expect(maxHeightFor(4096, DESKTOP)).toBe(16_384);
  });

  it('refuses a width the browser cannot draw at all, or limits that are not numbers', () => {
    expect(() => maxHeightFor(1080, { maxPixels: 100_000_000, maxSide: 1000 })).toThrow(
      s.widthTooLarge(1080),
    );
    expect(() => maxHeightFor(1080, { maxPixels: Number.NaN, maxSide: 16_384 })).toThrow(
      s.widthTooLarge(1080),
    );
  });
});

describe('planLongImage', () => {
  it('stacks three pages of mixed widths at one width (the browser test’s PDF)', () => {
    // 100, 110 and 120 points wide, all 200 tall, at 1080 px with a 16 px gap.
    const three = [100, 110, 120].map((width, index) => ({
      index,
      width,
      height: 200,
      rotation: 0,
    }));
    const plan = planLongImage(three, { width: 1080, gap: 16 }, DESKTOP);
    expect(plan.parts).toHaveLength(1);
    expect(plan.parts[0]?.pages.map((page) => [page.y, page.height])).toEqual([
      [0, 2160],
      [2176, 1964],
      [4156, 1800],
    ]);
    expect(plan.parts[0]).toMatchObject({ width: 1080, height: 5956 });
    expect(plan.shrunk).toEqual([]);
  });

  it('scales every page to the width: Letter at 1080 px is 1398 px tall', () => {
    const plan = planLongImage(pages(2), { width: 1080, gap: 0 }, DESKTOP);
    expect(plan.parts[0]?.pages).toEqual([
      { index: 0, x: 0, y: 0, width: 1080, height: 1398, shrunk: false },
      { index: 1, x: 0, y: 1398, width: 1080, height: 1398, shrunk: false },
    ]);
    expect(plan.parts[0]?.height).toBe(2796);
  });

  it('turns rotated pages before scaling them', () => {
    const plan = planLongImage([letter(0), letter(1, 90)], { width: 1000, gap: 10 }, DESKTOP);
    expect(plan.parts[0]?.pages.map((page) => page.height)).toEqual([1294, 773]);
    expect(plan.parts[0]?.height).toBe(1294 + 10 + 773);
  });

  it('splits between pages exactly where the next page would pass the limit', () => {
    // Pages 1398 tall with a 16 px gap: ten make 10 × 1398 + 9 × 16 = 14,124; an eleventh would
    // make 15,538, past the 15,534 an iPhone allows at 1080 wide, so it starts a new picture.
    const plan = planLongImage(pages(25), { width: 1080, gap: 16 }, IPHONE);
    expect(plan.maxHeight).toBe(15_534);
    expect(plan.parts.map((part) => part.pages.length)).toEqual([10, 10, 5]);
    expect(plan.parts.map((part) => part.height)).toEqual([14_124, 14_124, 5 * 1398 + 4 * 16]);
    for (const part of plan.parts) {
      expect(part.height).toBeLessThanOrEqual(plan.maxHeight);
      expect(part.width * part.height).toBeLessThanOrEqual(IPHONE.maxPixels);
      expect(part.pages[0]?.y).toBe(0);
    }
    // Pages stay in order across pictures.
    expect(plan.parts.flatMap((part) => part.pages.map((page) => page.index))).toEqual(
      Array.from({ length: 25 }, (_, index) => index),
    );
  });

  it('never starts a picture that one more page would have fitted in', () => {
    const plan = planLongImage(pages(40), { width: 1500, gap: 7 }, DESKTOP);
    for (const [at, part] of plan.parts.entries()) {
      const next = plan.parts[at + 1]?.pages[0];
      if (next) expect(part.height + 7 + next.height).toBeGreaterThan(plan.maxHeight);
    }
  });

  it('counts a split for a budget given in pixels and a maximum side', () => {
    // 1000 px wide pages 1000 px tall, 5,000,000 pixels: 5,000 px tall pictures.
    const squares = pages(12, (index) => ({ index, width: 100, height: 100, rotation: 0 }));
    const plan = planLongImage(
      squares,
      { width: 1000, gap: 0 },
      {
        maxPixels: 5_000_000,
        maxSide: 16_384,
      },
    );
    expect(plan.parts.map((part) => part.pages.length)).toEqual([5, 5, 2]);
    // The same budget with a smaller side limit: 3,000 px tall pictures.
    const sided = planLongImage(
      squares,
      { width: 1000, gap: 0 },
      {
        maxPixels: 5_000_000,
        maxSide: 3000,
      },
    );
    expect(sided.parts.map((part) => part.pages.length)).toEqual([3, 3, 3, 3]);
  });

  it('scales down a page taller than the limit on its own, centred, and says which', () => {
    // A strip 1 by 40 inches: 43,200 px tall at 1080 wide; at most 16,384 here.
    const strip = { index: 1, width: 72, height: 2880, rotation: 0 };
    const plan = planLongImage([letter(0), strip, letter(2)], { width: 1080, gap: 16 }, DESKTOP);
    expect(plan.shrunk).toEqual([2]);
    expect(plan.parts).toHaveLength(3);
    const placed = plan.parts[1]?.pages[0];
    expect(placed).toEqual({
      index: 1,
      x: Math.floor((1080 - 410) / 2),
      y: 0,
      width: 410,
      height: 16_384,
      shrunk: true,
    });
    expect(plan.parts[1]?.height).toBe(16_384);
  });

  it('keeps a picture one page wide even when the page fills the limit exactly', () => {
    const exact = { index: 0, width: 1000, height: 16_384, rotation: 0 };
    const plan = planLongImage([exact, exact], { width: 1000, gap: 0 }, DESKTOP);
    expect(plan.parts.map((part) => part.height)).toEqual([16_384, 16_384]);
    expect(plan.shrunk).toEqual([]);
  });

  it('gives an extremely wide page at least one pixel of height', () => {
    const plan = planLongImage(
      [{ index: 0, width: 1_000_000, height: 1, rotation: 0 }],
      { width: 1080, gap: 0 },
      DESKTOP,
    );
    expect(plan.parts[0]?.pages[0]?.height).toBe(1);
  });

  it('plans a thousand pages quickly, every picture within the limits', () => {
    const many = pages(MAX_PAGES);
    const started = performance.now();
    const plan = planLongImage(many, { width: 1080, gap: 16 }, IPHONE);
    expect(performance.now() - started).toBeLessThan(200);
    expect(plan.parts).toHaveLength(MAX_PAGES / 10);
    expect(plan.parts.reduce((sum, part) => sum + part.pages.length, 0)).toBe(MAX_PAGES);
    for (const part of plan.parts) expect(part.height).toBeLessThanOrEqual(15_534);
  });

  it('refuses zero pages, more than MAX_PAGES, and hostile sizes', () => {
    const options = { width: 1080, gap: 0 };
    expect(() => planLongImage([], options, DESKTOP)).toThrow(s.noPages);
    expect(() => planLongImage(pages(MAX_PAGES + 1), options, DESKTOP)).toThrow(
      s.tooManyPages(MAX_PAGES + 1, MAX_PAGES),
    );
    expect(() =>
      planLongImage(
        [letter(0), { index: 1, width: Number.NaN, height: 5, rotation: 0 }],
        options,
        DESKTOP,
      ),
    ).toThrow(s.pageHasNoSize(2));
    expect(() =>
      planLongImage([{ index: 0, width: 0, height: 0, rotation: 0 }], options, DESKTOP),
    ).toThrow(s.pageHasNoSize(1));
    expect(() => planLongImage(pages(1), { width: Number.NaN, gap: 0 }, DESKTOP)).toThrow(
      s.badWidth(MIN_WIDTH, MAX_WIDTH),
    );
    expect(() => planLongImage(pages(1), { width: 1080, gap: -5 }, DESKTOP)).toThrow(
      s.badGap(MAX_GAP),
    );
  });

  it('puts the gap between pages only', () => {
    const plan = planLongImage(pages(3), { width: 1080, gap: 400 }, DESKTOP);
    expect(plan.parts[0]?.height).toBe(3 * 1398 + 2 * 400);
    const single = planLongImage(pages(1), { width: 1080, gap: 400 }, DESKTOP);
    expect(single.parts[0]?.height).toBe(1398);
  });
});

describe('names', () => {
  it('names one picture and numbered parts after the PDF', () => {
    expect(imageName('Report.PDF', 'jpeg')).toBe('Report-long.jpg');
    expect(imageName('.pdf', 'png')).toBe('document-long.png');
    expect(partName('guide.pdf', 2, 3, 'png')).toBe('guide-long-02-of-3.png');
    expect(partName('guide.pdf', 7, 120, 'jpeg')).toBe('guide-long-007-of-120.jpg');
    expect(zipName('a b.pdf')).toBe('a b-long.zip');
  });

  it('writes page lists compactly', () => {
    expect(pageList([4, 2, 3, 9])).toBe('2–4, 9');
    expect(pageList([5])).toBe('5');
  });
});

describe('checkOutputBytes', () => {
  it('allows up to the limit and refuses past it', () => {
    expect(() => checkOutputBytes(MAX_OUTPUT_BYTES)).not.toThrow();
    expect(() => checkOutputBytes(MAX_OUTPUT_BYTES + 1)).toThrow(/passed 512 MB/);
  });
});

describe('longReport', () => {
  it('describes one picture by its pixel size', () => {
    const plan = planLongImage(pages(3), { width: 1080, gap: 0 }, DESKTOP);
    const report = longReport(plan, DESKTOP, 1234);
    expect(report.summary?.text).toBe(s.summaryOne(3, 1080, 4194));
    expect(report.sections.some((section) => section.kind === 'note')).toBe(false);
  });

  it('says why and into how many pictures a document was split, and which pages each holds', () => {
    const plan = planLongImage(pages(25), { width: 1080, gap: 16 }, IPHONE);
    const report = longReport(plan, IPHONE, 99);
    expect(report.summary?.text).toBe(s.summaryParts(25, 3));
    const note = report.sections.find((section) => section.kind === 'note');
    expect(note?.kind === 'note' && note.text).toBe(s.whySplit(3, 15_534, 1080, 16_384, '16.8'));
    const rows = report.sections.find((section) => section.kind === 'rows');
    expect(rows?.kind === 'rows' && rows.rows.map((row) => row.label)).toEqual([
      s.partPages(1, 1, 10),
      s.partPages(2, 11, 20),
      s.partPages(3, 21, 25),
    ]);
  });

  it('names the pages scaled down to fit', () => {
    const strip = { index: 0, width: 72, height: 2880, rotation: 0 };
    const report = longReport(planLongImage([strip], { width: 1080, gap: 0 }, DESKTOP), DESKTOP, 1);
    const warn = report.sections.find(
      (section) => section.kind === 'note' && section.tone === 'warn',
    );
    expect(warn?.kind === 'note' && warn.text).toBe(s.shrunk('1', 16_384));
  });
});

describe('planLongImage: known answers worked out by hand (review)', () => {
  const box = (index: number, width: number, height: number, rotation = 0): PageBox => ({
    index,
    width,
    height,
    rotation,
  });

  it('stacks mixed sizes and rotations at 1000 px with a 20 px gap: 4563 px in one picture', () => {
    const plan = planLongImage(
      [
        box(0, 500, 700), // 1400
        box(1, 600, 400, 90), // shown 400 × 600: 1500
        box(2, 800, 200, 180), // shown 800 × 200: 250
        box(3, 300, 900, 270), // shown 900 × 300: 333.33 → 333
        box(4, 100, 100, -90), // 1000
      ],
      { width: 1000, gap: 20 },
      DESKTOP,
    );
    expect(plan.maxHeight).toBe(16_384);
    expect(plan.parts).toHaveLength(1);
    const [part] = plan.parts;
    expect(part?.height).toBe(1400 + 1500 + 250 + 333 + 1000 + 4 * 20);
    expect(part?.pages.map((page) => [page.y, page.height])).toEqual([
      [0, 1400],
      [1420, 1500],
      [2940, 250],
      [3210, 333],
      [3563, 1000],
    ]);
    expect(part?.pages.every((page) => page.x === 0 && page.width === 1000)).toBe(true);
    expect(plan.shrunk).toEqual([]);
  });

  it('splits five 1400 px pages two to a picture under a 3 MP budget at 1000 px', () => {
    const plan = planLongImage(
      Array.from({ length: 5 }, (_, index) => box(index, 500, 700)),
      { width: 1000, gap: 20 },
      { maxPixels: 3_000_000, maxSide: 16_384 },
    );
    expect(plan.maxHeight).toBe(3000);
    expect(plan.parts.map((part) => part.height)).toEqual([2820, 2820, 1400]);
    expect(plan.parts.map((part) => part.pages.map((page) => page.index))).toEqual([
      [0, 1],
      [2, 3],
      [4],
    ]);
    for (const part of plan.parts) expect(part.width * part.height).toBeLessThanOrEqual(3_000_000);
  });

  it('puts one page in each picture when the side limit is below two pages and a gap', () => {
    const plan = planLongImage(
      Array.from({ length: 5 }, (_, index) => box(index, 500, 700)),
      { width: 1000, gap: 20 },
      { maxPixels: 100_000_000, maxSide: 2500 },
    );
    expect(plan.maxHeight).toBe(2500);
    expect(plan.parts.map((part) => part.pages.length)).toEqual([1, 1, 1, 1, 1]);
  });

  it('scales a single page taller than the limit to the limit, centred, proportions kept', () => {
    const plan = planLongImage(
      [box(0, 100, 1000)],
      { width: 1000, gap: 0 },
      { maxPixels: 3_000_000, maxSide: 16_384 },
    );
    expect(plan.parts).toEqual([
      {
        width: 1000,
        height: 3000,
        pages: [{ index: 0, x: 350, y: 0, width: 300, height: 3000, shrunk: true }],
      },
    ]);
    expect(plan.shrunk).toEqual([1]);
  });

  it('makes one Letter page 1080 × 1398 px', () => {
    const plan = planLongImage([letter(0)], { width: 1080, gap: 16 }, IPHONE);
    expect(plan.parts).toHaveLength(1);
    expect(plan.parts[0]?.height).toBe(1398);
  });

  it('cuts a thousand Letter pages into a hundred pictures of ten on an iPhone', () => {
    // At 1080 px an iPhone allows floor(16,777,216 / 1080) = 15,534 px. Ten pages and nine gaps
    // take 10 × 1398 + 9 × 16 = 14,124; eleven would take 15,538.
    const plan = planLongImage(pages(1000), { width: 1080, gap: 16 }, IPHONE);
    expect(plan.maxHeight).toBe(15_534);
    expect(plan.parts).toHaveLength(100);
    expect(new Set(plan.parts.map((part) => part.height))).toEqual(new Set([14_124]));
    expect(plan.parts[99]?.pages[9]?.index).toBe(999);
    expect(partName('book.pdf', 7, 100, 'png')).toBe('book-long-007-of-100.png');
  });

  it('refuses NaN, zero and negative page sizes and options before laying anything out', () => {
    for (const [width, height] of [
      [Number.NaN, 792],
      [612, 0],
      [-612, 792],
      [612, Number.POSITIVE_INFINITY],
    ] as const) {
      expect(() =>
        planLongImage([letter(0), box(1, width, height)], { width: 1080, gap: 0 }, DESKTOP),
      ).toThrow(s.pageHasNoSize(2));
    }
    expect(() => planLongImage([letter(0)], { width: Number.NaN, gap: 0 }, DESKTOP)).toThrow(
      s.badWidth(MIN_WIDTH, MAX_WIDTH),
    );
    expect(() => planLongImage([letter(0)], { width: 1080, gap: -1 }, DESKTOP)).toThrow(
      s.badGap(MAX_GAP),
    );
    expect(() =>
      planLongImage(
        [letter(0)],
        { width: 1080, gap: 0 },
        { maxPixels: Number.NaN, maxSide: 16_384 },
      ),
    ).toThrow(s.widthTooLarge(1080));
  });
});
