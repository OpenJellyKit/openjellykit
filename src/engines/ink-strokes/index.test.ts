import { describe, expect, it } from 'vitest';
import { ToolError } from '@/lib/errors';
import {
  addStroke,
  canRedo,
  canUndo,
  centerline,
  checkStroke,
  clearDrawing,
  emptyHistory,
  hasRealPressure,
  inkBounds,
  outlineBounds,
  outlinePath,
  pointWidths,
  redo,
  shapePath,
  smoothPoints,
  strokeOutlines,
  strokeShape,
  thinPoints,
  undo,
  type InkPoint,
  type Vec,
} from './index';

/** Points along a polyline through the corners, every `step` units, `msPerStep` apart. */
function along(corners: Vec[], step = 1, msPerStep = 4, pressure?: (t: number) => number) {
  const points: InkPoint[] = [];
  let time = 0;
  corners.forEach((corner, index) => {
    const next = corners[index + 1];
    if (!next) return;
    const length = Math.hypot(next.x - corner.x, next.y - corner.y);
    const count = Math.max(1, Math.round(length / step));
    for (let k = 0; k < count; k += 1) {
      const u = k / count;
      points.push({
        x: corner.x + (next.x - corner.x) * u,
        y: corner.y + (next.y - corner.y) * u,
        time,
        ...(pressure ? { pressure: pressure(points.length) } : {}),
      });
      time += msPerStep;
    }
  });
  const end = corners[corners.length - 1]!;
  points.push({
    x: end.x,
    y: end.y,
    time,
    ...(pressure ? { pressure: pressure(points.length) } : {}),
  });
  return points;
}

/** Non-zero winding number of the outlines around a point. */
function winding(outlines: readonly (readonly Vec[])[], point: Vec): number {
  let total = 0;
  for (const outline of outlines) {
    outline.forEach((a, index) => {
      const b = outline[(index + 1) % outline.length]!;
      const side = (b.x - a.x) * (point.y - a.y) - (point.x - a.x) * (b.y - a.y);
      if (a.y <= point.y) {
        if (b.y > point.y && side > 0) total += 1;
      } else if (b.y <= point.y && side < 0) total -= 1;
    });
  }
  return total;
}

function distanceToPolyline(point: Vec, line: readonly Vec[]): number {
  let best = Infinity;
  line.forEach((a, index) => {
    const b = line[index + 1] ?? a;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const lengthSquared = dx * dx + dy * dy;
    const t =
      lengthSquared === 0
        ? 0
        : Math.max(0, Math.min(1, ((point.x - a.x) * dx + (point.y - a.y) * dy) / lengthSquared));
    best = Math.min(best, Math.hypot(point.x - (a.x + t * dx), point.y - (a.y + t * dy)));
  });
  return best;
}

/** The centre line strokeShape draws around, with its default settings. */
function centreOf(points: InkPoint[], size: number): Vec[] {
  const thinned = thinPoints(points, size * 0.15);
  const smooth = smoothPoints(thinned, 2, size * 0.35);
  return centerline(smooth, new Array(thinned.length).fill(size), size * 0.5);
}

function deepFreeze<T>(value: T): T {
  if (value && typeof value === 'object') {
    Object.values(value).forEach(deepFreeze);
    Object.freeze(value);
  }
  return value;
}

function message(run: () => unknown): string {
  try {
    run();
  } catch (error) {
    expect(error).toBeInstanceOf(ToolError);
    return (error as Error).message;
  }
  throw new Error('expected a ToolError');
}

describe('checkStroke', () => {
  it('refuses NaN and infinite coordinates, times and pressures, naming the point', () => {
    const good = { x: 1, y: 2, time: 0 };
    expect(() => checkStroke([good])).not.toThrow();
    expect(message(() => checkStroke([good, { x: Number.NaN, y: 0, time: 1 }]))).toBe(
      'Point 2 of the stroke has a position, time or pressure that is not a finite number.',
    );
    expect(message(() => checkStroke([{ x: 0, y: Infinity, time: 0 }]))).toContain('Point 1');
    expect(message(() => checkStroke([{ x: 0, y: 0, time: -Infinity }]))).toContain('Point 1');
    expect(message(() => checkStroke([{ x: 0, y: 0, time: 0, pressure: NaN }]))).toContain(
      'Point 1',
    );
    expect(message(() => strokeShape([{ x: NaN, y: 0, time: 0 }], { size: 4 }))).toContain(
      'Point 1',
    );
    expect(message(() => addStroke(emptyHistory(), [{ x: 0, y: Infinity, time: 0 }]))).toContain(
      'Point 1',
    );
  });

  it('refuses a pen size that is not positive and settings that are not finite', () => {
    const line = along([
      { x: 0, y: 0 },
      { x: 10, y: 0 },
    ]);
    for (const size of [0, -1, NaN, Infinity]) {
      expect(message(() => strokeShape(line, { size }))).toBe(
        'The pen size must be a positive number.',
      );
    }
    expect(message(() => strokeShape(line, { size: 4, tolerance: -1 }))).toBe(
      'The stroke setting “tolerance” must be a finite number of zero or more.',
    );
    expect(message(() => strokeShape(line, { size: 4, fastSpeed: NaN }))).toContain('fastSpeed');
  });
});

describe('thinPoints', () => {
  it('drops points closer than the tolerance and keeps both ends', () => {
    const points = [0, 0.4, 0.8, 1.2, 2.5, 2.7, 3.1].map((x, time) => ({ x, y: 0, time }));
    // 3.1 is the end: it takes the place of 2.5, which is closer to it than the tolerance.
    expect(thinPoints(points, 1).map((p) => p.x)).toEqual([0, 1.2, 3.1]);
  });

  it('collapses repeated identical points into one', () => {
    const points = Array.from({ length: 50 }, (_, time) => ({ x: 5, y: 7, time }));
    expect(thinPoints(points, 0)).toEqual([{ x: 5, y: 7, time: 0 }]);
    expect(thinPoints(points, 3)).toHaveLength(1);
  });

  it('keeps a short final move as the end of the line', () => {
    const points = [
      { x: 0, y: 0, time: 0 },
      { x: 0.5, y: 0, time: 1 },
    ];
    expect(thinPoints(points, 2)).toEqual(points);
  });

  it('returns nothing for nothing', () => {
    expect(thinPoints([], 1)).toEqual([]);
  });
});

describe('hasRealPressure', () => {
  it('distrusts the constant pressure of a mouse or a finger', () => {
    expect(
      hasRealPressure(
        along(
          [
            { x: 0, y: 0 },
            { x: 50, y: 0 },
          ],
          1,
          4,
          () => 0.5,
        ),
      ),
    ).toBe(false);
    expect(
      hasRealPressure(
        along(
          [
            { x: 0, y: 0 },
            { x: 50, y: 0 },
          ],
          1,
          4,
          () => 0,
        ),
      ),
    ).toBe(false);
    expect(
      hasRealPressure(
        along([
          { x: 0, y: 0 },
          { x: 50, y: 0 },
        ]),
      ),
    ).toBe(false);
    expect(hasRealPressure([])).toBe(false);
  });

  it('trusts pressures that vary', () => {
    const pen = along(
      [
        { x: 0, y: 0 },
        { x: 50, y: 0 },
      ],
      1,
      4,
      (i) => 0.2 + i / 100,
    );
    expect(hasRealPressure(pen)).toBe(true);
  });

  it('distrusts pressure that only some points report', () => {
    const points: InkPoint[] = [
      { x: 0, y: 0, time: 0, pressure: 0.2 },
      { x: 1, y: 0, time: 1 },
      { x: 2, y: 0, time: 2, pressure: 0.9 },
    ];
    expect(hasRealPressure(points)).toBe(false);
  });
});

describe('pointWidths', () => {
  it('follows real pressure, between the thinnest share and the full size', () => {
    const pen = along(
      [
        { x: 0, y: 0 },
        { x: 400, y: 0 },
      ],
      1,
      4,
      (i) => (i < 200 ? 0 : 1),
    );
    const widths = pointWidths(pen, { size: 10, thinnest: 0.3 });
    expect(Math.min(...widths)).toBeCloseTo(3, 5);
    expect(Math.max(...widths)).toBeCloseTo(10, 5);
    expect(widths[100]).toBeCloseTo(3, 5);
    expect(widths[350]).toBeCloseTo(10, 5);
  });

  it('uses speed when pressure is constant: slow is wide, fast is thin', () => {
    const slow = along(
      [
        { x: 0, y: 0 },
        { x: 100, y: 0 },
      ],
      1,
      20,
      () => 0.5,
    );
    const fast = along(
      [
        { x: 0, y: 0 },
        { x: 100, y: 0 },
      ],
      1,
      0.2,
      () => 0.5,
    );
    const slowWidths = pointWidths(slow, { size: 10, fastSpeed: 2 });
    const fastWidths = pointWidths(fast, { size: 10, fastSpeed: 2 });
    // 0.05 units per ms is a fortieth of the fast speed: the line stays near full width.
    expect(slowWidths[80]!).toBeGreaterThan(9.5);
    // 5 units per ms is past the fast speed: the line reaches its thinnest, 40% of the size.
    expect(fastWidths[80]).toBeCloseTo(4, 5);
    expect(Math.min(...fastWidths)).toBeGreaterThanOrEqual(4 - 1e-9);
  });

  it('never lets the width change faster than the line is long', () => {
    const pen = along(
      [
        { x: 0, y: 0 },
        { x: 100, y: 0 },
      ],
      1,
      4,
      (i) => (i % 2 === 0 ? 0 : 1),
    );
    const widths = pointWidths(pen, { size: 20, thinnest: 0.05 });
    for (let i = 1; i < widths.length; i += 1) {
      expect(Math.abs(widths[i]! - widths[i - 1]!)).toBeLessThanOrEqual(0.6 + 1e-9);
    }
  });

  it('keeps the last speed when events share a time stamp', () => {
    const points = [0, 1, 2, 3, 4, 5].map((x) => ({ x: x * 10, y: 0, time: 0 }));
    expect(pointWidths(points, { size: 8 })).toEqual([8, 8, 8, 8, 8, 8]);
  });

  it('draws one width everywhere when asked, or when the thinnest share is 1', () => {
    const pen = along(
      [
        { x: 0, y: 0 },
        { x: 30, y: 0 },
      ],
      1,
      0.1,
      (i) => i / 40,
    );
    expect(new Set(pointWidths(pen, { size: 6, widthFrom: 'constant' }))).toEqual(new Set([6]));
    expect(new Set(pointWidths(pen, { size: 6, thinnest: 1 }))).toEqual(new Set([6]));
  });
});

describe('smoothPoints', () => {
  it('evens out jitter without moving the ends or any point past the limit', () => {
    const jittery = along([
      { x: 0, y: 0 },
      { x: 100, y: 0 },
    ]).map((p, i) => ({
      ...p,
      y: i % 2 === 0 ? 0.5 : -0.5,
    }));
    const smooth = smoothPoints(jittery, 2, 0.4);
    expect(smooth[0]).toEqual(jittery[0]);
    expect(smooth[smooth.length - 1]).toEqual(jittery[jittery.length - 1]);
    const inner = smooth.slice(5, -5);
    expect(Math.max(...inner.map((p) => Math.abs(p.y)))).toBeLessThan(0.15);
    smooth.forEach((p, i) => {
      expect(Math.hypot(p.x - jittery[i]!.x, p.y - jittery[i]!.y)).toBeLessThanOrEqual(0.4 + 1e-9);
    });
  });

  it('keeps pressure and time', () => {
    const pen = along(
      [
        { x: 0, y: 0 },
        { x: 0, y: 10 },
      ],
      1,
      3,
      (i) => i / 20,
    );
    smoothPoints(pen).forEach((p, i) => {
      expect(p.time).toBe(pen[i]!.time);
      expect(p.pressure).toBe(pen[i]!.pressure);
    });
  });
});

describe('strokeShape', () => {
  it('outlines a straight line of constant width as a capsule', () => {
    const line = along(
      [
        { x: 0, y: 0 },
        { x: 100, y: 0 },
      ],
      2,
    );
    const shape = strokeShape(line, { size: 10, widthFrom: 'constant' });
    expect(shape.outlines).toHaveLength(1);
    const box = shape.bounds!;
    expect(box.x).toBeCloseTo(-5, 9);
    expect(box.y).toBeCloseTo(-5, 9);
    expect(box.width).toBeCloseTo(110, 9);
    expect(box.height).toBeCloseTo(10, 9);
    // The centre line stays on the line and runs forward only: no wobble.
    const center = centerline(thinPoints(line, 1.5), new Array(line.length).fill(10), 5);
    center.forEach((p, i) => {
      expect(p.y).toBeCloseTo(0, 9);
      if (i > 0) expect(p.x).toBeGreaterThan(center[i - 1]!.x);
    });
  });

  it('draws a tap as a round dot of the full pen size', () => {
    const shape = strokeShape([{ x: 40, y: 20, time: 5, pressure: 0.5 }], { size: 8 });
    expect(shape.outlines).toHaveLength(1);
    const dot = shape.outlines[0]!;
    dot.forEach((p) => expect(Math.hypot(p.x - 40, p.y - 20)).toBeCloseTo(4, 9));
    expect(shape.bounds).toEqual({ x: 36, y: 16, width: 8, height: 8 });
  });

  it('winds a dot the same way as a line, so a dot over a line in one path leaves no hole', () => {
    const size = 8;
    const line = strokeShape(
      along([
        { x: 0, y: 20 },
        { x: 80, y: 20 },
      ]),
      { size, widthFrom: 'constant' },
    );
    const dot = strokeShape([{ x: 40, y: 20, time: 0 }], { size });
    expect(Math.sign(winding(dot.outlines, { x: 40, y: 20 }))).toBe(
      Math.sign(winding(line.outlines, { x: 40, y: 20 })),
    );
    // The dot over an i, filled together with the stroke it touches (as a PDF page might).
    const both = [...line.outlines, ...dot.outlines];
    for (let x = 37; x <= 43; x += 0.5) {
      for (let y = 17; y <= 23; y += 0.5) expect(winding(both, { x, y })).not.toBe(0);
    }
  });

  it('draws repeated identical points as the same dot as a tap', () => {
    const still = Array.from({ length: 200 }, (_, time) => ({ x: 40, y: 20, time }));
    expect(strokeShape(still, { size: 8 })).toEqual(
      strokeShape([{ x: 40, y: 20, time: 0 }], { size: 8 }),
    );
  });

  it('joins two points with a round-ended line', () => {
    const shape = strokeShape(
      [
        { x: 0, y: 0, time: 0 },
        { x: 30, y: 40, time: 100 },
      ],
      { size: 6, widthFrom: 'constant' },
    );
    expect(shape.outlines).toHaveLength(1);
    expect(winding(shape.outlines, { x: 15, y: 20 })).not.toBe(0);
    expect(winding(shape.outlines, { x: -2.5, y: 0 })).not.toBe(0);
    expect(winding(shape.outlines, { x: 30, y: 20 })).toBe(0);
    const box = shape.bounds!;
    // The round ends are polygons inscribed in the circle: within 0.5% of the radius.
    expect(box.x).toBeCloseTo(-3, 1);
    expect(box.y).toBeCloseTo(-3, 1);
    expect(box.width).toBeCloseTo(36, 1);
    expect(box.height).toBeCloseTo(46, 1);
    expect(box.x).toBeGreaterThanOrEqual(-3);
    expect(box.y).toBeGreaterThanOrEqual(-3);
  });

  it('covers a sharp zigzag with no hole and no ink far from the line', () => {
    const corners = [
      { x: 0, y: 0 },
      { x: 20, y: 30 },
      { x: 40, y: 0 },
      { x: 42, y: 30 },
      { x: 44, y: 0 },
      { x: 80, y: 30 },
    ];
    const zigzag = along(corners, 1, 6);
    const size = 8;
    const shape = strokeShape(zigzag, { size, widthFrom: 'constant' });
    const ink = shape.outlines;
    const center = centreOf(zigzag, size);
    // Every drawn point is inked, however sharp the turn.
    for (const p of zigzag) expect(winding(ink, p), `${p.x},${p.y}`).not.toBe(0);
    for (let x = -10; x <= 90; x += 0.5) {
      for (let y = -10; y <= 40; y += 0.5) {
        const inked = winding(ink, { x, y }) !== 0;
        // No hole: everything well inside the pen's reach of the centre line is inked.
        if (distanceToPolyline({ x, y }, center) < (size / 2) * 0.9) {
          expect(inked, `hole at ${x},${y}`).toBe(true);
        }
        // No blot: nothing beyond the pen's reach of the drawn line is.
        if (distanceToPolyline({ x, y }, corners) > size / 2 + 0.5) {
          expect(inked, `blot at ${x},${y}`).toBe(false);
        }
      }
    }
    // The centre line of a gentle zigzag moves forward only and stays near the corners.
    const gentle = thinPoints(along(corners.slice(0, 3), 1, 6), 1.2);
    const curve = centerline(gentle, new Array(gentle.length).fill(size), 2);
    curve.forEach((p, i) => {
      if (i > 0) expect(p.x).toBeGreaterThanOrEqual(curve[i - 1]!.x - 1e-9);
      expect(p.y).toBeLessThanOrEqual(30.5);
      expect(p.y).toBeGreaterThanOrEqual(-0.5);
    });
  });

  it('fills a hairpin turn without a hole at the bend', () => {
    const corners = [
      { x: 0, y: 0 },
      { x: 50, y: 0 },
      { x: 0, y: 3 },
    ];
    const pin = along(corners, 1, 5);
    const size = 10;
    const ink = strokeShape(pin, { size, widthFrom: 'constant' }).outlines;
    const center = centreOf(pin, size);
    expect(ink.length).toBeGreaterThan(1);
    for (let x = -6; x <= 56; x += 0.25) {
      for (let y = -6; y <= 9; y += 0.25) {
        if (distanceToPolyline({ x, y }, center) < (size / 2) * 0.9) {
          expect(winding(ink, { x, y }), `hole at ${x},${y}`).not.toBe(0);
        }
      }
    }
  });

  it('fills a stroke that crosses itself once, with no hole or double coat at the crossing', () => {
    // Most of a figure eight: it passes through (50, 50) twice.
    const loop = Array.from({ length: 400 }, (_, i) => {
      const t = -0.5 + ((Math.PI + 1) * i) / 399;
      return { x: 50 + 40 * Math.sin(t), y: 50 + 20 * Math.sin(2 * t), time: i * 4 };
    });
    const ink = strokeShape(loop, { size: 8, widthFrom: 'constant' }).outlines;
    const signs = new Set<number>();
    for (let x = 0; x <= 100; x += 0.5) {
      for (let y = 20; y <= 80; y += 0.5) {
        const turns = winding(ink, { x, y });
        if (turns !== 0) signs.add(Math.sign(turns));
      }
    }
    // Every outline turns one way: one non-zero fill paints the overlap once.
    expect([...signs]).toHaveLength(1);
    for (let dx = -3; dx <= 3; dx += 0.5) {
      for (let dy = -3; dy <= 3; dy += 0.5)
        expect(winding(ink, { x: 50 + dx, y: 50 + dy })).not.toBe(0);
    }
  });

  it('never folds the ink of a scribble inside out, whatever its turns and speeds', () => {
    let seed = 11;
    const random = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 2 ** 32;
    };
    for (let trial = 0; trial < 60; trial += 1) {
      const size = 2 + random() * 14;
      const scribble: InkPoint[] = [];
      let x = 0;
      let y = 0;
      let heading = random() * 2 * Math.PI;
      let time = 0;
      for (let i = 0; i < 40; i += 1) {
        heading += (random() - 0.5) * (random() < 0.2 ? 6 : 1.2);
        const step = random() * size * 1.5;
        x += Math.cos(heading) * step;
        y += Math.sin(heading) * step;
        time += 1 + random() * 20;
        scribble.push({ x, y, time, pressure: random() });
      }
      const shape = strokeShape(scribble, { size, thinnest: 0.35 });
      const box = shape.bounds!;
      const signs = new Set<number>();
      for (let k = 0; k < 600; k += 1) {
        const point = { x: box.x + random() * box.width, y: box.y + random() * box.height };
        // Every outline on its own, and all together: one direction, never cancelling.
        const each = shape.outlines.map((outline) => winding([outline], point));
        each.forEach((turns) => turns !== 0 && signs.add(Math.sign(turns)));
        if (each.some((turns) => turns !== 0)) expect(winding(shape.outlines, point)).not.toBe(0);
      }
      expect(signs.size, `trial ${trial}`).toBeLessThanOrEqual(1);
    }
  });

  it('turns thousands of points into a shape quickly', () => {
    const corners = Array.from({ length: 60 }, (_, i) => ({ x: i * 15, y: (i % 2) * 40 }));
    const points = along(corners, 0.2, 1, (i) => 0.3 + 0.4 * Math.sin(i / 50) ** 2);
    expect(points.length).toBeGreaterThan(5000);
    const started = performance.now();
    const shape = strokeShape(points, { size: 6 });
    const path = shapePath(shape, 1);
    expect(performance.now() - started).toBeLessThan(1500);
    expect(shape.outlines.length).toBeGreaterThan(0);
    expect(path.startsWith('M')).toBe(true);
  });

  it('gives no ink for an empty stroke', () => {
    expect(strokeShape([], { size: 4 })).toEqual({ outlines: [], bounds: null });
  });

  it('leaves its input untouched', () => {
    const pen = deepFreeze(
      along(
        [
          { x: 0, y: 0 },
          { x: 30, y: 10 },
          { x: 0, y: 20 },
        ],
        1,
        3,
        (i) => i / 90,
      ),
    );
    const before = JSON.stringify(pen);
    expect(() => strokeShape(pen, { size: 5 })).not.toThrow();
    expect(() => smoothPoints(pen, 3)).not.toThrow();
    expect(() => pointWidths(pen, { size: 5 })).not.toThrow();
    expect(JSON.stringify(pen)).toBe(before);
  });
});

describe('strokeOutlines', () => {
  it('gives nothing for no samples', () => {
    expect(strokeOutlines([])).toEqual([]);
  });
});

describe('outlinePath and shapePath', () => {
  it('writes a closed path of quadratic curves through the midpoints, rounded as asked', () => {
    const square = [
      { x: 0, y: 0 },
      { x: 10, y: 0 },
      { x: 10, y: 10 },
      { x: 0, y: 10 },
    ];
    expect(outlinePath(square)).toBe('M0 5Q0 0 5 0Q10 0 10 5Q10 10 5 10Q0 10 0 5Z');
    const odd = [
      { x: 0.123456, y: -0.0001 },
      { x: 1 / 3, y: 2 / 3 },
      { x: 1, y: 0 },
    ];
    expect(outlinePath(odd, 1)).toBe('M0.6 0Q0.1 0 0.2 0.3Q0.3 0.7 0.7 0.3Q1 0 0.6 0Z');
    expect(outlinePath([])).toBe('');
  });

  it('writes one sub-path per outline', () => {
    const pin = along(
      [
        { x: 0, y: 0 },
        { x: 50, y: 0 },
        { x: 0, y: 3 },
      ],
      1,
      5,
    );
    const shape = strokeShape(pin, { size: 10, widthFrom: 'constant' });
    const path = shapePath(shape, 2);
    expect(path.match(/M/g)).toHaveLength(shape.outlines.length);
    expect(path.match(/Z/g)).toHaveLength(shape.outlines.length);
    expect(path).not.toMatch(/NaN|Infinity|-0[ QZ]/);
  });
});

describe('inkBounds', () => {
  it('boxes several strokes with a margin, and is null with nothing drawn', () => {
    const a = strokeShape([{ x: 0, y: 0, time: 0 }], { size: 2 });
    const b = strokeShape([{ x: 100, y: 50, time: 0 }], { size: 4 });
    expect(inkBounds([a, b], 10)).toEqual({ x: -11, y: -11, width: 123, height: 73 });
    expect(inkBounds([])).toBeNull();
    expect(outlineBounds([[]])).toBeNull();
  });
});

describe('history', () => {
  const stroke = (x: number): InkPoint[] => [
    { x, y: 0, time: 0 },
    { x: x + 5, y: 5, time: 10 },
  ];

  it('adds, undoes, redoes and clears, returning new states each time', () => {
    const empty = emptyHistory();
    expect(canUndo(empty)).toBe(false);
    const one = addStroke(empty, stroke(0));
    const two = addStroke(one, stroke(10));
    expect(two.present).toHaveLength(2);
    expect(one.present).toHaveLength(1);
    const back = undo(two);
    expect(back.present).toEqual(one.present);
    expect(canRedo(back)).toBe(true);
    const again = redo(back);
    expect(again.present).toEqual(two.present);
    expect(canRedo(again)).toBe(false);
    const cleared = clearDrawing(again);
    expect(cleared.present).toEqual([]);
    expect(undo(cleared).present).toHaveLength(2);
    // A new stroke after an undo drops what could have been redone.
    expect(canRedo(addStroke(back, stroke(20)))).toBe(false);
  });

  it('changes nothing for an empty stroke, clearing nothing, or undo and redo at the ends', () => {
    const empty = emptyHistory();
    expect(addStroke(empty, [])).toBe(empty);
    expect(clearDrawing(empty)).toBe(empty);
    expect(undo(empty)).toBe(empty);
    expect(redo(empty)).toBe(empty);
  });

  it('keeps its own frozen copy of a stroke', () => {
    const points = stroke(0);
    const history = addStroke(emptyHistory(), points);
    points[0] = { x: 99, y: 99, time: 0 };
    expect(history.present[0]![0]).toEqual({ x: 0, y: 0, time: 0 });
    expect(Object.isFrozen(history.present)).toBe(true);
    expect(Object.isFrozen(history.present[0])).toBe(true);
  });

  it('forgets undo steps beyond its limit', () => {
    let history = emptyHistory();
    for (let i = 0; i < 520; i += 1) history = addStroke(history, stroke(i));
    expect(history.past).toHaveLength(500);
    expect(history.present).toHaveLength(520);
  });
});
