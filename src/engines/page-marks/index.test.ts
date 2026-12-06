import { describe, expect, it, vi } from 'vitest';
import {
  ALL_HANDLES,
  centeredMark,
  checkMark,
  clampMark,
  CORNER_HANDLES,
  fractionRatio,
  growMark,
  isUsable,
  markBetween,
  markFromEdges,
  markToBox,
  markToPageRect,
  markToPixels,
  MIN_MARK,
  moveMark,
  nudgeMark,
  resizeMark,
  type Mark,
  type PageFrame,
} from './index';

vi.mock('@/lib/vendor/pdfjs', () => ({ openPdf: vi.fn() }));

const BAD = 'A box on the page has no usable position or size.';
const mark = (x: number, y: number, width: number, height: number): Mark => ({
  x,
  y,
  width,
  height,
});

function expectInside(value: Mark) {
  expect(value.x).toBeGreaterThanOrEqual(0);
  expect(value.y).toBeGreaterThanOrEqual(0);
  expect(value.x + value.width).toBeLessThanOrEqual(1 + 1e-12);
  expect(value.y + value.height).toBeLessThanOrEqual(1 + 1e-12);
  expect(value.width).toBeGreaterThan(0);
  expect(value.height).toBeGreaterThan(0);
}

describe('checkMark', () => {
  it('passes a mark with a position and a size', () => {
    const value = mark(0.1, 0.2, 0.3, 0.4);
    expect(checkMark(value)).toBe(value);
  });

  it.each([
    ['NaN', mark(Number.NaN, 0, 0.1, 0.1)],
    ['infinity', mark(0, Number.POSITIVE_INFINITY, 0.1, 0.1)],
    ['no width', mark(0, 0, 0, 0.1)],
    ['a negative height', mark(0, 0, 0.1, -0.2)],
  ])('refuses %s', (_what, value) => {
    expect(() => checkMark(value)).toThrow(BAD);
  });
});

describe('clampMark', () => {
  it('leaves a mark that is on the page alone', () => {
    expect(clampMark(mark(0.1, 0.2, 0.3, 0.4))).toEqual(mark(0.1, 0.2, 0.3, 0.4));
  });

  it('moves a mark that hangs over an edge back inside without squeezing it', () => {
    const moved = clampMark(mark(0.9, -0.2, 0.3, 0.4));
    expect(moved.width).toBe(0.3);
    expect(moved.height).toBe(0.4);
    expect(moved.x).toBeCloseTo(0.7, 12);
    expect(moved.y).toBe(0);
  });

  it('cuts a mark larger than the page to the page', () => {
    expect(clampMark(mark(-1, -1, 5, 5))).toEqual(mark(0, 0, 1, 1));
  });

  it('grows a sliver to the smallest size', () => {
    const grown = clampMark(mark(0.5, 0.5, 0.0001, 0.0001));
    expect(grown.width).toBe(MIN_MARK);
    expect(grown.height).toBe(MIN_MARK);
  });

  it('refuses values that are not numbers', () => {
    expect(() => clampMark(mark(Number.NaN, 0, 1, 1))).toThrow(BAD);
  });
});

describe('moveMark and nudgeMark', () => {
  it('moves by the distance given', () => {
    const moved = moveMark(mark(0.1, 0.1, 0.2, 0.2), 0.05, -0.05);
    expect(moved.x).toBeCloseTo(0.15, 12);
    expect(moved.y).toBeCloseTo(0.05, 12);
    expect(moved.width).toBe(0.2);
  });

  it('stops at every edge and keeps the size', () => {
    const start = mark(0.4, 0.4, 0.2, 0.3);
    expect(moveMark(start, 9, 9)).toEqual(mark(0.8, 0.7, 0.2, 0.3));
    expect(moveMark(start, -9, -9)).toEqual(mark(0, 0, 0.2, 0.3));
  });

  it('treats a distance that is not a number as no movement', () => {
    expect(moveMark(mark(0.4, 0.4, 0.2, 0.2), Number.NaN, Number.POSITIVE_INFINITY)).toEqual(
      mark(0.4, 0.4, 0.2, 0.2),
    );
  });

  it('nudges one step in each direction', () => {
    const start = mark(0.5, 0.5, 0.1, 0.1);
    expect(nudgeMark(start, 'left', 0.01).x).toBeCloseTo(0.49, 12);
    expect(nudgeMark(start, 'right', 0.01).x).toBeCloseTo(0.51, 12);
    expect(nudgeMark(start, 'up', 0.01).y).toBeCloseTo(0.49, 12);
    expect(nudgeMark(start, 'down', 0.01).y).toBeCloseTo(0.51, 12);
  });

  it('a nudge against an edge leaves the mark where it is', () => {
    expect(nudgeMark(mark(0, 0, 0.1, 0.1), 'left', 0.05)).toEqual(mark(0, 0, 0.1, 0.1));
  });
});

describe('resizeMark', () => {
  const start = mark(0.2, 0.3, 0.4, 0.2);

  it('moves only the side it is given', () => {
    const wider = resizeMark(start, 'e', 0.1, 0.5);
    expect(wider.x).toBeCloseTo(0.2, 12);
    expect(wider.y).toBeCloseTo(0.3, 12);
    expect(wider.width).toBeCloseTo(0.5, 12);
    expect(wider.height).toBeCloseTo(0.2, 12);
    const taller = resizeMark(start, 'n', 0.5, -0.1);
    expect(taller.y).toBeCloseTo(0.2, 12);
    expect(taller.height).toBeCloseTo(0.3, 12);
    expect(taller.width).toBeCloseTo(0.4, 12);
  });

  it('keeps the opposite corner where it is, for every handle', () => {
    for (const handle of ALL_HANDLES) {
      const resized = resizeMark(start, handle, 0.03, -0.02);
      if (!handle.includes('w')) expect(resized.x).toBeCloseTo(start.x, 12);
      if (!handle.includes('n')) expect(resized.y).toBeCloseTo(start.y, 12);
      if (!handle.includes('e')) {
        expect(resized.x + resized.width).toBeCloseTo(start.x + start.width, 12);
      }
      if (!handle.includes('s')) {
        expect(resized.y + resized.height).toBeCloseTo(start.y + start.height, 12);
      }
      expectInside(resized);
    }
  });

  it('stops at the page edge and at the smallest size', () => {
    expect(resizeMark(start, 'se', 9, 9)).toEqual(mark(0.2, 0.3, 0.8, 0.7));
    const tiny = resizeMark(start, 'se', -9, -9);
    expect(tiny.width).toBeCloseTo(MIN_MARK, 12);
    expect(tiny.height).toBeCloseTo(MIN_MARK, 12);
    expect(tiny.x).toBeCloseTo(0.2, 12);
    const west = resizeMark(start, 'nw', -9, -9);
    expect(west.x).toBe(0);
    expect(west.y).toBe(0);
    expect(west.x + west.width).toBeCloseTo(0.6, 12);
  });

  it('honours a larger smallest size', () => {
    const resized = resizeMark(start, 'w', 9, 0, { min: { width: 0.1, height: 0.1 } });
    expect(resized.width).toBeCloseTo(0.1, 12);
    expect(resized.x + resized.width).toBeCloseTo(0.6, 12);
  });

  it('keeps the shape when given a ratio, from every corner', () => {
    const ratio = start.width / start.height;
    for (const handle of CORNER_HANDLES) {
      for (const [dx, dy] of [
        [0.1, 0.01],
        [-0.05, 0.2],
        [-0.3, -0.3],
        [5, 5],
      ] as const) {
        const resized = resizeMark(start, handle, dx, dy, { ratio });
        expect(resized.width / resized.height).toBeCloseTo(ratio, 9);
        expectInside(resized);
      }
    }
  });

  it('a corner with a ratio follows the movement that asks for more', () => {
    const resized = resizeMark(start, 'se', 0.2, 0, { ratio: 2 });
    expect(resized.width).toBeCloseTo(0.6, 12);
    expect(resized.height).toBeCloseTo(0.3, 12);
  });

  it('a ratio stops both sides when either reaches the edge', () => {
    // Room to the right is 0.8, room below is 0.7: at a ratio of 2 the height is what gives out.
    const resized = resizeMark(start, 'se', 9, 9, { ratio: 2 });
    expect(resized.width).toBeCloseTo(0.8, 12);
    expect(resized.height).toBeCloseTo(0.4, 12);
    const tall = resizeMark(mark(0.2, 0.3, 0.1, 0.2), 'se', 9, 9, { ratio: 0.5 });
    expect(tall.height).toBeCloseTo(0.7, 12);
    expect(tall.width).toBeCloseTo(0.35, 12);
  });

  it('ignores a ratio that is not a positive number', () => {
    expect(resizeMark(start, 'e', 0.1, 0, { ratio: Number.NaN }).height).toBeCloseTo(0.2, 12);
    expect(resizeMark(start, 'e', 0.1, 0, { ratio: 0 }).height).toBeCloseTo(0.2, 12);
  });

  it('refuses a mark that is not numbers', () => {
    expect(() => resizeMark(mark(0, 0, Number.NaN, 1), 'e', 0, 0)).toThrow(BAD);
  });
});

describe('growMark', () => {
  const start = mark(0.2, 0.2, 0.2, 0.1);

  it('changes one side at a time without a ratio', () => {
    expect(growMark(start, 'right', 0.05).width).toBeCloseTo(0.25, 12);
    expect(growMark(start, 'left', 0.05).width).toBeCloseTo(0.15, 12);
    expect(growMark(start, 'down', 0.05).height).toBeCloseTo(0.15, 12);
    expect(growMark(start, 'up', 0.05).height).toBeCloseTo(0.05, 12);
    expect(growMark(start, 'down', 0.05).width).toBeCloseTo(0.2, 12);
  });

  it('changes both sides together with one, and keeps the top-left corner', () => {
    for (const direction of ['right', 'down'] as const) {
      const larger = growMark(start, direction, 0.1, { ratio: 2 });
      expect(larger.width).toBeCloseTo(0.3, 12);
      expect(larger.height).toBeCloseTo(0.15, 12);
      expect(larger.x).toBeCloseTo(0.2, 12);
      expect(larger.y).toBeCloseTo(0.2, 12);
    }
    for (const direction of ['left', 'up'] as const) {
      expect(growMark(start, direction, 0.1, { ratio: 2 }).width).toBeCloseTo(0.1, 12);
    }
  });
});

describe('markBetween, isUsable and centeredMark', () => {
  it('makes the same rectangle whichever way the drag ran', () => {
    const expected = mark(0.2, 0.3, 0.4, 0.2);
    for (const [from, to] of [
      [
        { x: 0.2, y: 0.3 },
        { x: 0.6, y: 0.5 },
      ],
      [
        { x: 0.6, y: 0.5 },
        { x: 0.2, y: 0.3 },
      ],
      [
        { x: 0.6, y: 0.3 },
        { x: 0.2, y: 0.5 },
      ],
    ] as const) {
      const made = markBetween(from, to);
      expect(made.x).toBeCloseTo(expected.x, 12);
      expect(made.y).toBeCloseTo(expected.y, 12);
      expect(made.width).toBeCloseTo(expected.width, 12);
      expect(made.height).toBeCloseTo(expected.height, 12);
    }
  });

  it('cuts a drag that ran off the page to the page', () => {
    expect(markBetween({ x: -0.5, y: 0.5 }, { x: 0.5, y: 3 })).toEqual(mark(0, 0.5, 0.5, 0.5));
  });

  it('tells a drag from a slip', () => {
    expect(
      isUsable(markBetween({ x: 0.5, y: 0.5 }, { x: 0.501, y: 0.9 })),
      'a hairline is a slip',
    ).toBe(false);
    expect(isUsable(mark(0.1, 0.1, MIN_MARK, MIN_MARK))).toBe(true);
    expect(isUsable(mark(0.1, 0.1, Number.NaN, 0.2))).toBe(false);
  });

  it('centres a mark on a point and pushes it back inside at the edges', () => {
    const middle = centeredMark({ x: 0.5, y: 0.5 }, { width: 0.2, height: 0.1 });
    expect(middle.x).toBeCloseTo(0.4, 12);
    expect(middle.y).toBeCloseTo(0.45, 12);
    expect(centeredMark({ x: 1, y: 0 }, { width: 0.2, height: 0.1 })).toEqual(
      mark(0.8, 0, 0.2, 0.1),
    );
  });
});

describe('fractionRatio, markToBox and markFromEdges', () => {
  it('a square picture is wider than high, in fractions, on a tall page', () => {
    expect(fractionRatio({ width: 100, height: 100 }, { width: 600, height: 800 })).toBeCloseTo(
      800 / 600,
      12,
    );
    // And a mark of that ratio is square again in points.
    const ratio = fractionRatio({ width: 300, height: 100 }, { width: 595, height: 842 });
    const box = markToBox(mark(0, 0, 0.3, 0.3 / ratio), { width: 595, height: 842 });
    expect(box.width / box.height).toBeCloseTo(3, 9);
  });

  it('scales a mark to the shown page', () => {
    expect(markToBox(mark(0.5, 0.25, 0.1, 0.5), { width: 600, height: 800 })).toEqual(
      mark(300, 200, 60, 400),
    );
  });

  it('reads edges back as a mark, padded and cut to the page', () => {
    const shown = { width: 600, height: 800 };
    expect(markFromEdges({ left: 60, top: 80, right: 120, bottom: 160 }, shown)).toEqual(
      mark(0.1, 0.1, 0.1, 0.1),
    );
    const padded = markFromEdges({ left: 60, top: 80, right: 120, bottom: 160 }, shown, 6);
    expect(padded?.x).toBeCloseTo(0.09, 12);
    expect(padded?.width).toBeCloseTo(0.12, 12);
    const cut = markFromEdges({ left: -50, top: 780, right: 30, bottom: 900 }, shown);
    expect(cut?.x).toBe(0);
    expect(cut?.y).toBeCloseTo(0.975, 12);
    expect(cut?.width).toBeCloseTo(0.05, 12);
    expect(cut?.height).toBeCloseTo(0.025, 12);
  });

  it('accepts edges given the other way round', () => {
    const shown = { width: 100, height: 100 };
    const made = markFromEdges({ left: 40, top: 60, right: 10, bottom: 20 }, shown);
    expect(made?.x).toBeCloseTo(0.1, 12);
    expect(made?.y).toBeCloseTo(0.2, 12);
    expect(made?.width).toBeCloseTo(0.3, 12);
    expect(made?.height).toBeCloseTo(0.4, 12);
  });

  it('gives nothing for edges off the page, an empty page or values that are not numbers', () => {
    const shown = { width: 100, height: 100 };
    expect(markFromEdges({ left: 200, top: 0, right: 300, bottom: 10 }, shown)).toBeNull();
    expect(markFromEdges({ left: 0, top: 0, right: 10, bottom: 10 }, { width: 0, height: 9 })).toBe(
      null,
    );
    expect(markFromEdges({ left: Number.NaN, top: 0, right: 1, bottom: 1 }, shown)).toBeNull();
  });
});

describe('markToPixels', () => {
  it('covers exactly the pixels of a mark that falls on pixel boundaries', () => {
    expect(markToPixels(mark(0.25, 0.5, 0.5, 0.25), { width: 400, height: 200 })).toEqual(
      mark(100, 100, 200, 50),
    );
  });

  it('moves every edge outwards, never inwards', () => {
    // 0.101 × 1000 = 101; 0.2995 × 1000 = 299.5 → the far edge is pixel 300.
    const pixels = markToPixels(mark(0.1011, 0.1011, 0.1984, 0.1984), {
      width: 1000,
      height: 1000,
    });
    expect(pixels).toEqual(mark(101, 101, 199, 199));
    const sliver = markToPixels(mark(0.5004, 0.5004, 0.0001, 0.0001), {
      width: 1000,
      height: 1000,
    });
    expect(sliver).toEqual(mark(500, 500, 1, 1));
  });

  it('always covers the mark, at any size of page', () => {
    for (const size of [37, 100, 613, 2480]) {
      for (const value of [mark(0.123, 0.456, 0.321, 0.2), mark(0.9, 0.9, 0.1, 0.1)]) {
        const pixels = markToPixels(value, { width: size, height: size });
        expect(pixels.x).toBeLessThanOrEqual(value.x * size);
        expect(pixels.y).toBeLessThanOrEqual(value.y * size);
        expect(pixels.x + pixels.width).toBeGreaterThanOrEqual(
          Math.min(size, (value.x + value.width) * size) - 1e-9,
        );
        expect(pixels.y + pixels.height).toBeGreaterThanOrEqual(
          Math.min(size, (value.y + value.height) * size) - 1e-9,
        );
        expect(pixels.x + pixels.width).toBeLessThanOrEqual(size);
      }
    }
  });

  it('stays on the bitmap for a mark that hangs over it', () => {
    expect(markToPixels(mark(-0.5, 0.5, 2, 2), { width: 10, height: 10 })).toEqual(
      mark(0, 5, 10, 5),
    );
  });
});

describe('markToPageRect', () => {
  // A crop box that does not start at the origin, 400 wide and 600 high.
  const frame = (rotation: number): PageFrame => ({
    x: 10,
    y: 20,
    width: 400,
    height: 600,
    rotation,
  });
  // The quarter of the shown page at its top left.
  const corner = mark(0, 0, 0.25, 0.25);

  it('measures from the crop box on an upright page', () => {
    // Shown 400 × 600: the mark is 100 × 150, its bottom left 450 above the bottom.
    expect(markToPageRect(corner, frame(0))).toEqual({
      x: 10,
      y: 20 + 450,
      width: 100,
      height: 150,
      angle: 0,
    });
  });

  it('turns with a page shown a quarter turn clockwise', () => {
    // Shown 600 × 400: the mark is 150 × 100. The shown top left is the page's own bottom left.
    const rect = markToPageRect(corner, frame(90));
    expect(rect).toMatchObject({ width: 150, height: 100, angle: 90 });
    // Shown bottom-left of the mark: 0 across, 300 up. Up on screen is left on the page.
    expect(rect.x).toBeCloseTo(10 + 400 - 300, 9);
    expect(rect.y).toBeCloseTo(20, 9);
  });

  it('turns with a page shown upside down', () => {
    const rect = markToPageRect(corner, frame(180));
    expect(rect).toMatchObject({ width: 100, height: 150, angle: 180 });
    expect(rect.x).toBeCloseTo(10 + 400, 9);
    expect(rect.y).toBeCloseTo(20 + 600 - 450, 9);
  });

  it('turns with a page shown three quarter turns clockwise', () => {
    const rect = markToPageRect(corner, frame(270));
    expect(rect).toMatchObject({ width: 150, height: 100, angle: 270 });
    expect(rect.x).toBeCloseTo(10 + 300, 9);
    expect(rect.y).toBeCloseTo(20 + 600, 9);
  });

  it('reads a rotation written oddly the way viewers do', () => {
    expect(markToPageRect(corner, frame(-90)).angle).toBe(270);
    expect(markToPageRect(corner, frame(450)).angle).toBe(90);
  });

  /**
   * The independent check: draw the rectangle as pdf-lib would (its own corner, then `width`
   * along the turned x axis and `height` along the turned y axis), turn the page for display as a
   * viewer does, and the four corners must be the mark's, whatever the rotation.
   */
  it.each([0, 90, 180, 270])('lands on the mark as shown at %i degrees', (rotation) => {
    const page = frame(rotation);
    const value = mark(0.2, 0.1, 0.35, 0.15);
    const rect = markToPageRect(value, page);
    const turn = (rect.angle * Math.PI) / 180;
    const ux = [Math.cos(turn), Math.sin(turn)] as const;
    const uy = [-Math.sin(turn), Math.cos(turn)] as const;
    const cornersOnPage = [
      [0, 0],
      [rect.width, 0],
      [rect.width, rect.height],
      [0, rect.height],
    ].map(([a, b]) => ({
      x: rect.x + a! * ux[0] + b! * uy[0],
      y: rect.y + a! * ux[1] + b! * uy[1],
    }));
    // A viewer's map from the page's own space to the screen, top-left origin, y down.
    const toScreen = ({ x, y }: { x: number; y: number }) => {
      const px = x - page.x;
      const py = y - page.y;
      switch (rotation) {
        case 90:
          return { x: py, y: px };
        case 180:
          return { x: page.width - px, y: py };
        case 270:
          return { x: page.height - py, y: page.width - px };
        default:
          return { x: px, y: page.height - py };
      }
    };
    const shown =
      rotation % 180 === 0
        ? { width: page.width, height: page.height }
        : { width: page.height, height: page.width };
    const screen = cornersOnPage.map(toScreen);
    const xs = screen.map((point) => point.x);
    const ys = screen.map((point) => point.y);
    expect(Math.min(...xs) / shown.width).toBeCloseTo(value.x, 9);
    expect(Math.max(...xs) / shown.width).toBeCloseTo(value.x + value.width, 9);
    expect(Math.min(...ys) / shown.height).toBeCloseTo(value.y, 9);
    expect(Math.max(...ys) / shown.height).toBeCloseTo(value.y + value.height, 9);
    // And upright: the picture's bottom-left corner is the lowest and leftmost on screen.
    expect(screen[0]!.x).toBeCloseTo(Math.min(...xs), 9);
    expect(screen[0]!.y).toBeCloseTo(Math.max(...ys), 9);
  });

  it('refuses a mark that is not numbers', () => {
    expect(() => markToPageRect(mark(0, 0, 0, 0), frame(0))).toThrow(BAD);
  });
});
