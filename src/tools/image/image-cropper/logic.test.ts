import { describe, expect, it } from 'vitest';
import { applyMatrix, planRender, type Size } from '@/engines/image-canvas';
import { ToolError } from '@/lib/errors';
import {
  aspectRatio,
  aspectTerms,
  checkPicture,
  clampRect,
  croppedName,
  describeAspect,
  describeChange,
  describeRect,
  drawRect,
  fitAspect,
  fullRect,
  handlePoint,
  HANDLES,
  MAX_STAGE_ZOOM,
  mirrorOrientation,
  mirrorRect,
  moveRect,
  orientedSize,
  planExport,
  previewSize,
  rectPercent,
  resizeRect,
  setRectField,
  stageSize,
  swapAspect,
  toImagePoint,
  toScreenLength,
  toSourceRect,
  turnOrientation,
  turnRect,
  UPRIGHT,
  type Orientation,
  type Rect,
} from './logic';
import { fields, type Options } from './options';
import { s } from './strings';

const PHOTO: Size = { width: 4000, height: 3000 };
const rect = (x: number, y: number, width: number, height: number): Rect => ({
  x,
  y,
  width,
  height,
});

/** Whole pixels, at least 1 × 1, inside the picture: what every function here must return. */
function expectInside(r: Rect, bounds: Size) {
  for (const value of [r.x, r.y, r.width, r.height]) expect(Number.isInteger(value)).toBe(true);
  expect(r.width).toBeGreaterThanOrEqual(1);
  expect(r.height).toBeGreaterThanOrEqual(1);
  expect(r.x).toBeGreaterThanOrEqual(0);
  expect(r.y).toBeGreaterThanOrEqual(0);
  expect(r.x + r.width).toBeLessThanOrEqual(bounds.width);
  expect(r.y + r.height).toBeLessThanOrEqual(bounds.height);
}

/** A deterministic stream of numbers in [0, 1), so the property tests fail the same way twice. */
function seeded(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 2 ** 32;
  };
}

const ALL_ASPECTS = fields.aspect.options.map((option) => option.value);
const ORIENTATIONS: Orientation[] = ([0, 1, 2, 3] as const).flatMap((quarters) =>
  [false, true].flatMap((flipH) => [false, true].map((flipV) => ({ quarters, flipH, flipV }))),
);

describe('aspect ratio', () => {
  it('is free by default and reads every preset as width over height', () => {
    expect(aspectRatio({ aspect: 'free', swapped: false })).toBeNull();
    expect(aspectRatio({ aspect: '1:1', swapped: false })).toBe(1);
    expect(aspectRatio({ aspect: '4:3', swapped: false })).toBeCloseTo(4 / 3, 12);
    expect(aspectRatio({ aspect: '3:2', swapped: false })).toBe(1.5);
    expect(aspectRatio({ aspect: '16:9', swapped: false })).toBeCloseTo(16 / 9, 12);
    expect(aspectRatio({ aspect: '4:5', swapped: false })).toBe(0.8);
    expect(aspectRatio({ aspect: '9:16', swapped: false })).toBe(0.5625);
  });

  it('turns a locked shape on its side when swapped, and leaves free and square alone', () => {
    expect(aspectTerms({ aspect: '4:3', swapped: true })).toEqual([3, 4]);
    expect(aspectTerms({ aspect: '4:5', swapped: true })).toEqual([5, 4]);
    expect(aspectTerms({ aspect: '1:1', swapped: true })).toEqual([1, 1]);
    expect(aspectTerms({ aspect: 'free', swapped: true })).toBeNull();
  });

  it('swaps to the preset that already names the turned shape', () => {
    expect(swapAspect({ aspect: '16:9', swapped: false })).toEqual({
      aspect: '9:16',
      swapped: false,
    });
    expect(swapAspect({ aspect: '9:16', swapped: false })).toEqual({
      aspect: '16:9',
      swapped: false,
    });
  });

  it('swaps the other shapes with the flag, and back again', () => {
    expect(swapAspect({ aspect: '4:3', swapped: false })).toEqual({ aspect: '4:3', swapped: true });
    expect(swapAspect({ aspect: '4:3', swapped: true })).toEqual({ aspect: '4:3', swapped: false });
    expect(swapAspect({ aspect: '4:5', swapped: false })).toEqual({ aspect: '4:5', swapped: true });
  });

  it('has nothing to swap while free or square', () => {
    expect(swapAspect({ aspect: 'free', swapped: false })).toEqual({
      aspect: 'free',
      swapped: false,
    });
    expect(swapAspect({ aspect: '1:1', swapped: false })).toEqual({
      aspect: '1:1',
      swapped: false,
    });
  });

  it('inverts the ratio on every swap and returns after two', () => {
    for (const aspect of ALL_ASPECTS) {
      for (const swapped of [false, true]) {
        const start: Pick<Options, 'aspect' | 'swapped'> = { aspect, swapped };
        const once = swapAspect(start);
        const before = aspectRatio(start);
        const after = aspectRatio(once);
        if (before === null) expect(after).toBeNull();
        else expect(after).toBeCloseTo(1 / before, 12);
        expect(aspectRatio(swapAspect(once))).toEqual(before);
      }
    }
  });
});

describe('clampRect and fullRect', () => {
  it('selects the whole picture', () => {
    expect(fullRect(PHOTO)).toEqual(rect(0, 0, 4000, 3000));
    expect(fullRect({ width: 1, height: 1 })).toEqual(rect(0, 0, 1, 1));
  });

  it('leaves a selection that fits alone', () => {
    expect(clampRect(rect(10, 20, 300, 200), PHOTO)).toEqual(rect(10, 20, 300, 200));
  });

  it('moves a selection that hangs over an edge back in without squeezing it', () => {
    expect(clampRect(rect(3900, 2900, 300, 200), PHOTO)).toEqual(rect(3700, 2800, 300, 200));
    expect(clampRect(rect(-50, -1, 300, 200), PHOTO)).toEqual(rect(0, 0, 300, 200));
  });

  it('never returns less than one pixel or more than the picture', () => {
    expect(clampRect(rect(5, 5, 0, -3), PHOTO)).toEqual(rect(5, 5, 1, 1));
    expect(clampRect(rect(5, 5, 9999, 9999), PHOTO)).toEqual(rect(0, 0, 4000, 3000));
  });

  it('rounds fractions to whole pixels', () => {
    expect(clampRect(rect(1.4, 2.6, 10.5, 9.49), PHOTO)).toEqual(rect(1, 3, 11, 9));
  });

  it('falls back to the whole picture for numbers that are not numbers', () => {
    expect(clampRect(rect(NaN, Infinity, NaN, -Infinity), PHOTO)).toEqual(rect(0, 0, 4000, 3000));
  });

  it('works on a one pixel picture and treats a broken size as one pixel', () => {
    expect(clampRect(rect(4, 4, 4, 4), { width: 1, height: 1 })).toEqual(rect(0, 0, 1, 1));
    expect(clampRect(rect(4, 4, 4, 4), { width: NaN, height: 0 })).toEqual(rect(0, 0, 1, 1));
  });
});

describe('fitAspect', () => {
  it('selects the largest centred square of a whole photo', () => {
    expect(fitAspect(fullRect(PHOTO), PHOTO, 1)).toEqual(rect(500, 0, 3000, 3000));
  });

  it('keeps the full width for a shape wider than the picture', () => {
    expect(fitAspect(fullRect(PHOTO), PHOTO, 16 / 9)).toEqual(rect(0, 375, 4000, 2250));
  });

  it('keeps the full height for a portrait shape, to the nearest pixel', () => {
    // 3000 × 9/16 = 1687.5: the same rounding as the batch cropper.
    expect(fitAspect(fullRect(PHOTO), PHOTO, 9 / 16)).toEqual(rect(1156, 0, 1688, 3000));
  });

  it('does not shrink for good when stepping through shapes and back', () => {
    const square = fitAspect(fullRect(PHOTO), PHOTO, 1);
    const wide = fitAspect(square, PHOTO, 16 / 9);
    expect(wide).toEqual(rect(0, 375, 4000, 2250));
    expect(fitAspect(wide, PHOTO, 1)).toEqual(rect(500, 0, 3000, 3000));
  });

  it('keeps the middle and the area of a small selection', () => {
    const fitted = fitAspect(rect(1000, 1000, 400, 100), PHOTO, 1);
    expect(fitted).toEqual(rect(1100, 950, 200, 200));
  });

  it('slides a selection near a corner back inside', () => {
    const fitted = fitAspect(rect(3900, 0, 100, 900), PHOTO, 1);
    expect(fitted).toEqual(rect(3700, 300, 300, 300));
  });

  it('only makes the selection fit when there is no ratio, or a broken one', () => {
    expect(fitAspect(rect(3900, 10, 300, 20), PHOTO, null)).toEqual(rect(3700, 10, 300, 20));
    for (const broken of [0, -2, NaN, Infinity]) {
      expect(fitAspect(rect(10, 10, 300, 20), PHOTO, broken)).toEqual(rect(10, 10, 300, 20));
    }
  });

  it('holds every preset to within a pixel on any picture large enough to hold it', () => {
    const random = seeded(7);
    for (let round = 0; round < 300; round += 1) {
      const bounds = {
        width: 40 + Math.floor(random() * 5000),
        height: 40 + Math.floor(random() * 5000),
      };
      const start = clampRect(
        rect(
          random() * bounds.width,
          random() * bounds.height,
          random() * bounds.width,
          random() * bounds.height,
        ),
        bounds,
      );
      for (const aspect of ALL_ASPECTS) {
        const ratio = aspectRatio({ aspect, swapped: random() < 0.5 });
        const fitted = fitAspect(start, bounds, ratio);
        expectInside(fitted, bounds);
        if (ratio === null) continue;
        // One side is exact; the other is that side through the ratio, rounded.
        const exact =
          Math.abs(fitted.width - fitted.height * ratio) <= 0.5 + 1e-9 ||
          Math.abs(fitted.height - fitted.width / ratio) <= 0.5 + 1e-9;
        expect(exact, `${aspect} in ${bounds.width}×${bounds.height}`).toBe(true);
      }
    }
  });

  it('gives a one pixel side where the picture is too thin for the shape', () => {
    expect(fitAspect(rect(0, 0, 100, 1), { width: 100, height: 1 }, 9 / 16)).toEqual(
      rect(50, 0, 1, 1),
    );
    expect(fitAspect(rect(0, 0, 1, 1), { width: 1, height: 1 }, 16 / 9)).toEqual(rect(0, 0, 1, 1));
  });
});

describe('moveRect', () => {
  it('moves by whole pixels', () => {
    expect(moveRect(rect(100, 100, 50, 40), 7, -3, PHOTO)).toEqual(rect(107, 97, 50, 40));
    expect(moveRect(rect(100, 100, 50, 40), 0.4, 0.6, PHOTO)).toEqual(rect(100, 101, 50, 40));
  });

  it('stops at every edge and keeps its size', () => {
    expect(moveRect(rect(100, 100, 50, 40), -500, -500, PHOTO)).toEqual(rect(0, 0, 50, 40));
    expect(moveRect(rect(100, 100, 50, 40), 9e9, 9e9, PHOTO)).toEqual(rect(3950, 2960, 50, 40));
  });

  it('ignores a distance that is not a number', () => {
    expect(moveRect(rect(100, 100, 50, 40), NaN, Infinity, PHOTO)).toEqual(rect(100, 100, 50, 40));
  });

  it('cannot move a selection that fills the picture', () => {
    expect(moveRect(fullRect(PHOTO), 10, 10, PHOTO)).toEqual(fullRect(PHOTO));
  });
});

describe('resizeRect, free', () => {
  const start = rect(1000, 1000, 400, 300);

  it('moves one side and leaves the other three', () => {
    expect(resizeRect(start, 'e', { x: 1600, y: 0 }, PHOTO, null)).toEqual(
      rect(1000, 1000, 600, 300),
    );
    expect(resizeRect(start, 'w', { x: 900, y: 0 }, PHOTO, null)).toEqual(
      rect(900, 1000, 500, 300),
    );
    expect(resizeRect(start, 's', { x: 0, y: 1500 }, PHOTO, null)).toEqual(
      rect(1000, 1000, 400, 500),
    );
    expect(resizeRect(start, 'n', { x: 0, y: 800 }, PHOTO, null)).toEqual(
      rect(1000, 800, 400, 500),
    );
  });

  it('moves two sides from a corner against the opposite corner', () => {
    expect(resizeRect(start, 'se', { x: 1500, y: 1400 }, PHOTO, null)).toEqual(
      rect(1000, 1000, 500, 400),
    );
    expect(resizeRect(start, 'nw', { x: 900, y: 950 }, PHOTO, null)).toEqual(
      rect(900, 950, 500, 350),
    );
    expect(resizeRect(start, 'ne', { x: 1450, y: 990 }, PHOTO, null)).toEqual(
      rect(1000, 990, 450, 310),
    );
    expect(resizeRect(start, 'sw', { x: 990, y: 1310 }, PHOTO, null)).toEqual(
      rect(990, 1000, 410, 310),
    );
  });

  it('stops at the edges of the picture', () => {
    expect(resizeRect(start, 'se', { x: 99999, y: 99999 }, PHOTO, null)).toEqual(
      rect(1000, 1000, 3000, 2000),
    );
    expect(resizeRect(start, 'nw', { x: -50, y: -50 }, PHOTO, null)).toEqual(
      rect(0, 0, 1400, 1300),
    );
  });

  it('turns over when a handle is dragged past the opposite side', () => {
    expect(resizeRect(start, 'e', { x: 700, y: 0 }, PHOTO, null)).toEqual(
      rect(700, 1000, 300, 300),
    );
    expect(resizeRect(start, 'se', { x: 900, y: 800 }, PHOTO, null)).toEqual(
      rect(900, 800, 100, 200),
    );
  });

  it('keeps one pixel when a handle is dragged onto the opposite side', () => {
    expect(resizeRect(start, 'e', { x: 1000, y: 0 }, PHOTO, null)).toEqual(
      rect(1000, 1000, 1, 300),
    );
    expect(resizeRect(start, 'w', { x: 1400, y: 0 }, PHOTO, null)).toEqual(
      rect(1399, 1000, 1, 300),
    );
    expect(resizeRect(start, 'n', { x: 0, y: 1300 }, PHOTO, null)).toEqual(
      rect(1000, 1299, 400, 1),
    );
    // At the picture's own edge the one pixel can only go inwards.
    expect(resizeRect(rect(3900, 0, 100, 100), 'w', { x: 4000, y: 0 }, PHOTO, null)).toEqual(
      rect(3999, 0, 1, 100),
    );
  });

  it('holds its place for a point that is not a number', () => {
    expect(resizeRect(start, 'e', { x: NaN, y: NaN }, PHOTO, null)).toEqual(
      rect(1000, 1000, 1, 300),
    );
  });
});

describe('resizeRect, with a locked ratio', () => {
  const start = rect(1000, 1000, 400, 400);

  it('follows the longer pull from a corner', () => {
    expect(resizeRect(start, 'se', { x: 1600, y: 1100 }, PHOTO, 1)).toEqual(
      rect(1000, 1000, 600, 600),
    );
    expect(resizeRect(start, 'se', { x: 1100, y: 1700 }, PHOTO, 1)).toEqual(
      rect(1000, 1000, 700, 700),
    );
    expect(resizeRect(start, 'nw', { x: 1100, y: 1300 }, PHOTO, 1)).toEqual(
      rect(1100, 1100, 300, 300),
    );
  });

  it('keeps 16:9 exact when the width allows it', () => {
    const wide = resizeRect(rect(0, 0, 160, 90), 'se', { x: 1920, y: 10 }, PHOTO, 16 / 9);
    expect(wide).toEqual(rect(0, 0, 1920, 1080));
  });

  it('stops where either side meets an edge, with the opposite corner fixed', () => {
    expect(resizeRect(start, 'se', { x: 99999, y: 1001 }, PHOTO, 1)).toEqual(
      rect(1000, 1000, 2000, 2000),
    );
    expect(resizeRect(start, 'nw', { x: -99999, y: 1399 }, PHOTO, 1)).toEqual(
      rect(0, 0, 1400, 1400),
    );
  });

  it('grows evenly about the middle from a side handle', () => {
    expect(resizeRect(start, 'e', { x: 1600, y: 0 }, PHOTO, 1)).toEqual(rect(1000, 900, 600, 600));
    expect(resizeRect(start, 's', { x: 0, y: 1600 }, PHOTO, 1)).toEqual(rect(900, 1000, 600, 600));
    expect(resizeRect(start, 'w', { x: 1200, y: 0 }, PHOTO, 1)).toEqual(rect(1200, 1100, 200, 200));
    expect(resizeRect(start, 'n', { x: 0, y: 1300 }, PHOTO, 1)).toEqual(rect(1150, 1300, 100, 100));
  });

  it('slides along an edge a side handle would otherwise cross', () => {
    const top = rect(1000, 0, 400, 400);
    expect(resizeRect(top, 'e', { x: 1800, y: 0 }, PHOTO, 1)).toEqual(rect(1000, 0, 800, 800));
  });

  it('is limited by the other dimension from a side handle', () => {
    expect(resizeRect(start, 'e', { x: 99999, y: 0 }, PHOTO, 1)).toEqual(rect(1000, 0, 3000, 3000));
  });

  it('turns over past the fixed corner and keeps the shape', () => {
    expect(resizeRect(start, 'se', { x: 700, y: 900 }, PHOTO, 1)).toEqual(rect(700, 700, 300, 300));
  });

  it('never leaves the picture or loses its shape, whatever is dragged where', () => {
    const random = seeded(11);
    for (let round = 0; round < 400; round += 1) {
      const bounds = {
        width: 60 + Math.floor(random() * 3000),
        height: 60 + Math.floor(random() * 3000),
      };
      const ratio = aspectRatio({
        aspect: ALL_ASPECTS[Math.floor(random() * ALL_ASPECTS.length)] ?? 'free',
        swapped: random() < 0.5,
      });
      const from = fitAspect(
        rect(
          random() * bounds.width,
          random() * bounds.height,
          30 + random() * 400,
          30 + random() * 400,
        ),
        bounds,
        ratio,
      );
      for (const handle of HANDLES) {
        const to = {
          x: (random() * 1.6 - 0.3) * bounds.width,
          y: (random() * 1.6 - 0.3) * bounds.height,
        };
        const next = resizeRect(from, handle, to, bounds, ratio);
        expectInside(next, bounds);
        if (ratio === null) continue;
        const exact =
          Math.abs(next.width - next.height * ratio) <= 0.5 + 1e-9 ||
          Math.abs(next.height - next.width / ratio) <= 0.5 + 1e-9;
        expect(exact, `${handle} ${JSON.stringify({ from, to, next, ratio })}`).toBe(true);
      }
    }
  });

  it('leaves a selection as it is when a handle is dropped where it was picked up', () => {
    const free = rect(120, 80, 333, 211);
    for (const handle of HANDLES) {
      expect(resizeRect(free, handle, handlePoint(free, handle), PHOTO, null)).toEqual(free);
    }
    const locked = rect(120, 80, 320, 180);
    for (const handle of ['nw', 'ne', 'se', 'sw'] as const) {
      expect(resizeRect(locked, handle, handlePoint(locked, handle), PHOTO, 16 / 9)).toEqual(
        locked,
      );
    }
  });
});

describe('handlePoint', () => {
  it('names the corners and the middles of the sides', () => {
    const r = rect(10, 20, 100, 50);
    expect(handlePoint(r, 'nw')).toEqual({ x: 10, y: 20 });
    expect(handlePoint(r, 'n')).toEqual({ x: 60, y: 20 });
    expect(handlePoint(r, 'ne')).toEqual({ x: 110, y: 20 });
    expect(handlePoint(r, 'e')).toEqual({ x: 110, y: 45 });
    expect(handlePoint(r, 'se')).toEqual({ x: 110, y: 70 });
    expect(handlePoint(r, 's')).toEqual({ x: 60, y: 70 });
    expect(handlePoint(r, 'sw')).toEqual({ x: 10, y: 70 });
    expect(handlePoint(r, 'w')).toEqual({ x: 10, y: 45 });
  });
});

describe('drawRect', () => {
  it('spans two points in any direction', () => {
    expect(drawRect({ x: 100, y: 100 }, { x: 300, y: 250 }, PHOTO, null)).toEqual(
      rect(100, 100, 200, 150),
    );
    expect(drawRect({ x: 300, y: 250 }, { x: 100, y: 100 }, PHOTO, null)).toEqual(
      rect(100, 100, 200, 150),
    );
  });

  it('stays on the picture when the drag leaves it', () => {
    expect(drawRect({ x: 3900.4, y: 2900.2 }, { x: 5000, y: 5000 }, PHOTO, null)).toEqual(
      rect(3900, 2900, 100, 100),
    );
    expect(drawRect({ x: -40, y: -40 }, { x: 10, y: 20 }, PHOTO, null)).toEqual(rect(0, 0, 10, 20));
  });

  it('is one pixel for a drag that goes nowhere, even in the far corner', () => {
    expect(drawRect({ x: 50, y: 50 }, { x: 50, y: 50 }, PHOTO, null)).toEqual(rect(50, 50, 1, 1));
    expect(drawRect({ x: 4000, y: 3000 }, { x: 4000, y: 3000 }, PHOTO, null)).toEqual(
      rect(3999, 2999, 1, 1),
    );
  });

  it('holds a ratio while drawing, in every direction', () => {
    expect(drawRect({ x: 1000, y: 1000 }, { x: 1320, y: 1010 }, PHOTO, 16 / 9)).toEqual(
      rect(1000, 1000, 320, 180),
    );
    expect(drawRect({ x: 1000, y: 1000 }, { x: 680, y: 990 }, PHOTO, 16 / 9)).toEqual(
      rect(680, 820, 320, 180),
    );
    expect(drawRect({ x: 4000, y: 3000 }, { x: 4000, y: 3000 }, PHOTO, 1)).toEqual(
      rect(3999, 2999, 1, 1),
    );
  });
});

describe('setRectField', () => {
  const start = rect(1000, 1000, 400, 300);

  it('sets a position and stops it at the edge', () => {
    expect(setRectField(start, 'x', 12, PHOTO, null)).toEqual(rect(12, 1000, 400, 300));
    expect(setRectField(start, 'y', 99999, PHOTO, null)).toEqual(rect(1000, 2700, 400, 300));
    expect(setRectField(start, 'x', -5, PHOTO, null)).toEqual(rect(0, 1000, 400, 300));
  });

  it('sets a size and leaves the other side alone when free', () => {
    expect(setRectField(start, 'width', 1234, PHOTO, null)).toEqual(rect(1000, 1000, 1234, 300));
    expect(setRectField(start, 'height', 77.6, PHOTO, null)).toEqual(rect(1000, 1000, 400, 78));
  });

  it('slides back from the far edge to make room for a typed size', () => {
    expect(setRectField(start, 'width', 3500, PHOTO, null)).toEqual(rect(500, 1000, 3500, 300));
    expect(setRectField(start, 'width', 99999, PHOTO, null)).toEqual(rect(0, 1000, 4000, 300));
    expect(setRectField(start, 'height', 0, PHOTO, null)).toEqual(rect(1000, 1000, 400, 1));
    expect(setRectField(start, 'height', -40, PHOTO, null)).toEqual(rect(1000, 1000, 400, 1));
  });

  it('brings the other side along when the ratio is locked', () => {
    expect(setRectField(start, 'width', 1920, PHOTO, 16 / 9)).toEqual(rect(1000, 1000, 1920, 1080));
    expect(setRectField(start, 'height', 1080, PHOTO, 16 / 9)).toEqual(
      rect(1000, 1000, 1920, 1080),
    );
  });

  it('takes a typed height as typed, so stepping it down by one always moves', () => {
    // 100 × 178 at 9:16; a height of 177 must not come back as 178.
    const tall = rect(0, 0, 100, 178);
    expect(setRectField(tall, 'height', 177, PHOTO, 9 / 16)).toEqual(rect(0, 0, 100, 177));
    expect(setRectField(tall, 'height', 176, PHOTO, 9 / 16)).toEqual(rect(0, 0, 99, 176));
    expect(setRectField(tall, 'width', 99, PHOTO, 9 / 16)).toEqual(rect(0, 0, 99, 176));
  });

  it('caps a locked size at what the picture holds', () => {
    expect(setRectField(start, 'width', 99999, PHOTO, 1)).toEqual(rect(1000, 0, 3000, 3000));
  });

  it('ignores a value that is not a number', () => {
    expect(setRectField(start, 'width', NaN, PHOTO, null)).toEqual(start);
    expect(setRectField(start, 'x', Infinity, PHOTO, 1)).toEqual(start);
  });
});

/* A second, independent implementation: pictures as grids of numbered pixels. */
type Grid = number[][];
const grid = (width: number, height: number): Grid =>
  Array.from({ length: height }, (_, y) => Array.from({ length: width }, (_, x) => y * width + x));
const turnGrid = (g: Grid): Grid =>
  Array.from({ length: g[0]?.length ?? 0 }, (_, row) =>
    Array.from({ length: g.length }, (_, column) => g[g.length - 1 - column]?.[row] ?? -1),
  );
function orientGrid(g: Grid, o: Orientation): Grid {
  let out = g;
  if (o.flipH) out = out.map((row) => [...row].reverse());
  if (o.flipV) out = [...out].reverse();
  for (let turn = 0; turn < o.quarters; turn += 1) out = turnGrid(out);
  return out;
}
const cutGrid = (g: Grid, r: Rect): Grid =>
  g.slice(r.y, r.y + r.height).map((row) => row.slice(r.x, r.x + r.width));

describe('turning and mirroring', () => {
  const source: Size = { width: 7, height: 4 };

  it('swaps the sides of the picture after an odd number of quarter turns', () => {
    expect(orientedSize(source, UPRIGHT)).toEqual({ width: 7, height: 4 });
    expect(orientedSize(source, { quarters: 1, flipH: false, flipV: false })).toEqual({
      width: 4,
      height: 7,
    });
    expect(orientedSize(source, { quarters: 2, flipH: true, flipV: true })).toEqual({
      width: 7,
      height: 4,
    });
    expect(orientedSize(source, { quarters: 3, flipH: false, flipV: false })).toEqual({
      width: 4,
      height: 7,
    });
  });

  it('turns clockwise and back, wrapping after four', () => {
    expect(turnOrientation(UPRIGHT, 1).quarters).toBe(1);
    expect(turnOrientation(UPRIGHT, -1).quarters).toBe(3);
    let o = UPRIGHT;
    for (let turn = 0; turn < 4; turn += 1) o = turnOrientation(o, 1);
    expect(o).toEqual(UPRIGHT);
  });

  it('carries a selection round with the picture: top left goes to top right', () => {
    const turned = turnRect(rect(0, 0, 2, 1), source, 1);
    expect(turned).toEqual({ rect: rect(3, 0, 1, 2), bounds: { width: 4, height: 7 } });
    const back = turnRect(turned.rect, turned.bounds, -1);
    expect(back).toEqual({ rect: rect(0, 0, 2, 1), bounds: source });
  });

  it('mirrors a selection across either axis, and back', () => {
    const r = rect(1, 0, 2, 3);
    expect(mirrorRect(r, source, 'h')).toEqual(rect(4, 0, 2, 3));
    expect(mirrorRect(r, source, 'v')).toEqual(rect(1, 1, 2, 3));
    expect(mirrorRect(mirrorRect(r, source, 'h'), source, 'h')).toEqual(r);
  });

  it('cuts the same pixels from the stored picture as the selection shows', () => {
    const picture = grid(source.width, source.height);
    for (const orientation of ORIENTATIONS) {
      const shown = orientGrid(picture, orientation);
      const bounds = orientedSize(source, orientation);
      for (const selection of [
        fullRect(bounds),
        rect(0, 0, 1, 1),
        rect(1, 1, 2, 3),
        rect(bounds.width - 2, bounds.height - 1, 2, 1),
        rect(0, 1, bounds.width, 2),
      ]) {
        const piece = toSourceRect(selection, source, orientation);
        expectInside(piece, source);
        expect(orientGrid(cutGrid(picture, piece), orientation)).toEqual(cutGrid(shown, selection));
      }
    }
  });

  it('agrees with the engine that draws the picture about where a selection lands', () => {
    for (const orientation of ORIENTATIONS) {
      const bounds = orientedSize(source, orientation);
      const selection = rect(1, 0, 2, 3);
      const piece = toSourceRect(selection, source, orientation);
      const { matrix } = planRender(source, {
        rotate: orientation.quarters * 90,
        flipH: orientation.flipH,
        flipV: orientation.flipV,
      });
      const corners = [
        applyMatrix(matrix, piece.x, piece.y),
        applyMatrix(matrix, piece.x + piece.width, piece.y + piece.height),
      ];
      const xs = corners.map(([x]) => x);
      const ys = corners.map(([, y]) => y);
      expect({
        x: Math.round(Math.min(...xs)),
        y: Math.round(Math.min(...ys)),
        width: Math.round(Math.max(...xs) - Math.min(...xs)),
        height: Math.round(Math.max(...ys) - Math.min(...ys)),
      }).toEqual(selection);
      expectInside(selection, bounds);
    }
  });

  it('keeps the same pixels selected when the view is turned or mirrored', () => {
    const picture = grid(source.width, source.height);
    for (const orientation of ORIENTATIONS) {
      const bounds = orientedSize(source, orientation);
      const selection = rect(1, 0, 2, 3);
      const before = cutGrid(orientGrid(picture, orientation), selection);

      for (const turn of [1, -1] as const) {
        const next = turnOrientation(orientation, turn);
        const moved = turnRect(selection, bounds, turn);
        expect(moved.bounds).toEqual(orientedSize(source, next));
        expect(toSourceRect(moved.rect, source, next)).toEqual(
          toSourceRect(selection, source, orientation),
        );
      }

      for (const axis of ['h', 'v'] as const) {
        const next = mirrorOrientation(orientation, axis);
        const moved = mirrorRect(selection, bounds, axis);
        expect(toSourceRect(moved, source, next)).toEqual(
          toSourceRect(selection, source, orientation),
        );
        // And what is seen really is the mirror image of what was seen.
        const after = cutGrid(orientGrid(picture, next), moved);
        const mirrored =
          axis === 'h' ? before.map((row) => [...row].reverse()) : [...before].reverse();
        expect(after).toEqual(mirrored);
      }
    }
  });

  it('undoes itself: four turns, or the same mirror twice', () => {
    for (const orientation of ORIENTATIONS) {
      expect(mirrorOrientation(mirrorOrientation(orientation, 'h'), 'h')).toEqual(orientation);
      expect(mirrorOrientation(mirrorOrientation(orientation, 'v'), 'v')).toEqual(orientation);
      expect(turnOrientation(turnOrientation(orientation, 1), -1)).toEqual(orientation);
    }
  });
});

describe('screen and picture', () => {
  it('shows a large photo as large as its room, proportions kept', () => {
    expect(stageSize(PHOTO, { width: 800, height: 900 })).toEqual({ width: 800, height: 600 });
    expect(stageSize(PHOTO, { width: 2000, height: 600 })).toEqual({ width: 800, height: 600 });
  });

  it('enlarges a small picture to fill the room, up to a limit', () => {
    expect(stageSize({ width: 64, height: 48 }, { width: 640, height: 600 })).toEqual({
      width: 640,
      height: 480,
    });
    expect(stageSize({ width: 4, height: 4 }, { width: 640, height: 600 })).toEqual({
      width: 4 * MAX_STAGE_ZOOM,
      height: 4 * MAX_STAGE_ZOOM,
    });
  });

  it('never shows less than a pixel, and survives a room that is not measured yet', () => {
    expect(stageSize({ width: 10000, height: 10 }, { width: 300, height: 300 })).toEqual({
      width: 300,
      height: 1,
    });
    expect(stageSize(PHOTO, { width: 0, height: 0 })).toEqual({ width: 1, height: 1 });
    expect(stageSize({ width: 100, height: 50 }, { width: NaN, height: NaN })).toEqual({
      width: 100,
      height: 50,
    });
  });

  it('draws the preview no larger than the picture or the cap', () => {
    expect(previewSize(PHOTO, 2000)).toEqual({ width: 2000, height: 1500 });
    expect(previewSize({ width: 3000, height: 4000 }, 2000)).toEqual({ width: 1500, height: 2000 });
    expect(previewSize({ width: 64, height: 48 }, 2000)).toEqual({ width: 64, height: 48 });
  });

  it('turns a point on screen into a point of the picture', () => {
    const box = { left: 100, top: 50, width: 800, height: 600 };
    expect(toImagePoint({ x: 100, y: 50 }, box, PHOTO)).toEqual({ x: 0, y: 0 });
    expect(toImagePoint({ x: 900, y: 650 }, box, PHOTO)).toEqual({ x: 4000, y: 3000 });
    expect(toImagePoint({ x: 500, y: 350 }, box, PHOTO)).toEqual({ x: 2000, y: 1500 });
    // Outside the stage is outside the picture: the caller clamps.
    expect(toImagePoint({ x: 0, y: 0 }, box, PHOTO)).toEqual({ x: -500, y: -250 });
  });

  it('does not divide by a stage that has no size yet', () => {
    expect(toImagePoint({ x: 5, y: 5 }, { left: 0, top: 0, width: 0, height: 0 }, PHOTO)).toEqual({
      x: 0,
      y: 0,
    });
  });

  it('measures a length of the picture on screen', () => {
    expect(toScreenLength(1000, 800, 4000)).toBe(200);
    expect(toScreenLength(1000, 800, 0)).toBe(0);
  });

  it('places a selection by percentages', () => {
    expect(rectPercent(rect(1000, 750, 2000, 1500), PHOTO)).toEqual({
      left: 25,
      top: 25,
      width: 50,
      height: 50,
    });
    expect(rectPercent(fullRect(PHOTO), PHOTO)).toEqual({
      left: 0,
      top: 0,
      width: 100,
      height: 100,
    });
  });

  it('round-trips a drag: screen to picture to percent lands under the pointer', () => {
    const box = { left: 13, top: 7, width: 640, height: 480 };
    const start = rect(1000, 750, 2000, 1500);
    const to = toImagePoint({ x: 13 + 480, y: 7 + 360 }, box, PHOTO);
    const next = resizeRect(start, 'se', to, PHOTO, null);
    const percent = rectPercent(next, PHOTO);
    expect(((percent.left + percent.width) / 100) * box.width).toBeCloseTo(480, 0);
    expect(((percent.top + percent.height) / 100) * box.height).toBeCloseTo(360, 0);
  });
});

describe('planExport', () => {
  const big = 100_000_000;

  it('saves the selection pixel for pixel from an upright picture', () => {
    expect(planExport(rect(10, 20, 300, 200), PHOTO, UPRIGHT, big)).toEqual({
      piece: rect(10, 20, 300, 200),
      rotate: 0,
      flipH: false,
      flipV: false,
      width: 300,
      height: 200,
      reduced: false,
    });
  });

  it('cuts from the stored picture and turns the piece when the view is turned', () => {
    const turned: Orientation = { quarters: 1, flipH: false, flipV: false };
    // Shown 3000 × 4000; the top-left 300 × 200 of that is the bottom-left of the stored photo.
    const plan = planExport(rect(0, 0, 300, 200), PHOTO, turned, big);
    expect(plan.piece).toEqual(rect(0, 2700, 200, 300));
    expect(plan).toMatchObject({ rotate: 90, width: 300, height: 200, reduced: false });
  });

  it('passes mirrors on to the engine', () => {
    const mirrored: Orientation = { quarters: 2, flipH: true, flipV: false };
    expect(planExport(fullRect(PHOTO), PHOTO, mirrored, big)).toMatchObject({
      piece: fullRect(PHOTO),
      rotate: 180,
      flipH: true,
      flipV: false,
    });
  });

  it('saves smaller, in proportion, where the device cannot draw the whole selection', () => {
    const phone = 4096 * 4096;
    const huge: Size = { width: 8000, height: 6000 };
    const plan = planExport(fullRect(huge), huge, UPRIGHT, phone);
    expect(plan.reduced).toBe(true);
    expect(plan.width * plan.height).toBeLessThanOrEqual(phone);
    expect(plan.width / plan.height).toBeCloseTo(4 / 3, 2);
    expect(plan.piece).toEqual(fullRect(huge));
    // A selection that fits is untouched.
    expect(planExport(rect(0, 0, 4000, 4000), huge, UPRIGHT, phone)).toMatchObject({
      width: 4000,
      height: 4000,
      reduced: false,
    });
  });

  it('brings a selection that lies outside the picture back in before cutting', () => {
    expect(planExport(rect(3990, 2990, 500, 500), PHOTO, UPRIGHT, big).piece).toEqual(
      rect(3500, 2500, 500, 500),
    );
  });

  it('refuses a picture with no pixels, in words', () => {
    for (const empty of [
      { width: 0, height: 10 },
      { width: 10, height: 0 },
      { width: NaN, height: 10 },
      { width: 10, height: Infinity },
    ]) {
      expect(() => planExport(rect(0, 0, 1, 1), empty, UPRIGHT, big)).toThrow(ToolError);
      expect(() => planExport(rect(0, 0, 1, 1), empty, UPRIGHT, big)).toThrow(s.noPixels);
    }
    expect(checkPicture({ width: 1, height: 1 })).toEqual({ width: 1, height: 1 });
  });
});

describe('croppedName', () => {
  it('adds -cropped and the extension of the format written', () => {
    expect(croppedName('beach.jpg', 'image/jpeg')).toBe('beach-cropped.jpg');
    expect(croppedName('Beach.HEIC', 'image/png')).toBe('Beach-cropped.png');
    expect(croppedName('scan.final.tiff', 'image/webp')).toBe('scan.final-cropped.webp');
  });

  it('keeps accents, emoji and other scripts in the name', () => {
    expect(croppedName('Été à la plage 🏖️.png', 'image/png')).toBe('Été à la plage 🏖️-cropped.png');
    expect(croppedName('写真.jpeg', 'image/jpeg')).toBe('写真-cropped.jpg');
  });

  it('names a picture that came with no name', () => {
    expect(croppedName('', 'image/png')).toBe('image-cropped.png');
    expect(croppedName('   ', 'image/jpeg')).toBe('image-cropped.jpg');
  });
});

describe('describing the result', () => {
  it('names proportions that reduce to small whole numbers', () => {
    expect(describeAspect(1920, 1080)).toBe('16:9');
    expect(describeAspect(4000, 3000)).toBe('4:3');
    expect(describeAspect(500, 500)).toBe('1:1');
    expect(describeAspect(1080, 1350)).toBe('4:5');
  });

  it('names a common shape that is off by a pixel of rounding', () => {
    expect(describeAspect(1688, 3000)).toBe('9:16');
    expect(describeAspect(1921, 1281)).toBe('3:2');
  });

  it('falls back to the width for a height of one', () => {
    expect(describeAspect(2390, 1001)).toBe('2.39:1');
    expect(describeAspect(1001, 2390)).toBe('0.42:1');
    // Exact, but 27:22 tells nobody anything.
    expect(describeAspect(648, 528)).toBe('1.23:1');
  });

  it('describes a broken size as a single pixel', () => {
    expect(describeAspect(NaN, 0)).toBe('1:1');
  });

  it('says how much was cut away, and what share of the pixels is left', () => {
    expect(describeChange({ width: 2000, height: 1500 }, PHOTO)).toBe(
      '−2,000 × −1,500 px, 25% of the pixels',
    );
    expect(describeChange({ width: 4000, height: 2250 }, PHOTO)).toBe(
      '0 × −750 px, 75% of the pixels',
    );
  });

  it('says so when nothing was cut, and never claims 0% of a picture', () => {
    expect(describeChange(PHOTO, PHOTO)).toBe(s.wholePicture);
    expect(describeChange({ width: 10, height: 10 }, PHOTO)).toBe(
      '−3,990 × −2,990 px, under 1% of the pixels',
    );
  });

  it('puts a selection into words', () => {
    expect(describeRect(rect(1200, 30, 1920, 1080))).toBe(
      '1,920 × 1,080 px, 1,200 px from the left and 30 px from the top',
    );
  });
});
