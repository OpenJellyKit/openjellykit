import { describe, expect, it } from 'vitest';
import { addStroke, emptyHistory, hasRealPressure, type InkPoint } from '@/engines/ink-strokes';
import { ToolError } from '@/lib/errors';
import {
  exportPlan,
  exportSize,
  inkColor,
  liftPoint,
  MARGIN,
  MOST_PIXELS_ACROSS,
  penStyle,
  signatureSvg,
  SURFACE,
  surfacePoint,
} from './logic';

const PEN = { ink: 'blue', color: '#7a1c1c', thickness: 4, vary: true, pngHeight: '200' } as const;

/** A horizontal stroke from (x0, y) to (x1, y), one point per unit, 5 ms apart. */
function line(x0: number, x1: number, y: number): InkPoint[] {
  return Array.from({ length: x1 - x0 + 1 }, (_, i) => ({ x: x0 + i, y, time: i * 5 }));
}

function drawing(...strokes: InkPoint[][]) {
  return strokes.reduce((history, stroke) => addStroke(history, stroke), emptyHistory()).present;
}

describe('inkColor', () => {
  it('starts with dark blue and black, and takes another color in #rrggbb form', () => {
    expect(inkColor({ ink: 'blue', color: '#123456' })).toBe('#1b2a6b');
    expect(inkColor({ ink: 'black', color: '#123456' })).toBe('#000000');
    expect(inkColor({ ink: 'other', color: '#A1B2C3' })).toBe('#a1b2c3');
  });

  it('never writes a color that is not #rrggbb into the SVG', () => {
    expect(inkColor({ ink: 'other', color: '"/><script>' })).toBe('#1b2a6b');
    expect(inkColor({ ink: 'other', color: 'red' })).toBe('#1b2a6b');
  });
});

describe('penStyle', () => {
  it('maps thickness 1 to 10 onto 2.5 to 16 units and keeps it in range', () => {
    expect(penStyle({ thickness: 1, vary: true }).size).toBe(2.5);
    expect(penStyle({ thickness: 10, vary: true }).size).toBe(16);
    expect(penStyle({ thickness: 0, vary: true }).size).toBe(2.5);
    expect(penStyle({ thickness: 99, vary: true }).size).toBe(16);
  });

  it('varies the width only when asked', () => {
    expect(penStyle({ thickness: 4, vary: true }).widthFrom).toBe('auto');
    expect(penStyle({ thickness: 4, vary: false }).widthFrom).toBe('constant');
  });
});

describe('surfacePoint', () => {
  const rect = { left: 100, top: 50, width: 500, height: 200 };

  it('maps the screen onto the drawing units, whatever the size on screen', () => {
    expect(surfacePoint(100, 50, rect, 7)).toEqual({ x: 0, y: 0, time: 7 });
    expect(surfacePoint(350, 150, rect, 8, 0.3)).toEqual({
      x: 500,
      y: 200,
      time: 8,
      pressure: 0.3,
    });
    expect(surfacePoint(600, 250, rect, 9)).toEqual({
      x: SURFACE.width,
      y: SURFACE.height,
      time: 9,
    });
    const half = { left: 0, top: 0, width: 250, height: 100 };
    expect(surfacePoint(125, 50, half, 0)).toEqual({ x: 500, y: 200, time: 0 });
  });

  it('holds a pointer dragged off the surface to its edge', () => {
    expect(surfacePoint(0, 1000, rect, 1)).toEqual({ x: 0, y: SURFACE.height, time: 1 });
  });

  it('ignores a hidden surface and positions that are not numbers', () => {
    expect(surfacePoint(10, 10, { ...rect, width: 0 }, 1)).toBeNull();
    expect(surfacePoint(Number.NaN, 10, rect, 1)).toBeNull();
    expect(surfacePoint(10, 10, rect, Number.POSITIVE_INFINITY)).toBeNull();
    expect(surfacePoint(150, 60, rect, 1, Number.NaN)).toEqual({ x: 100, y: 20, time: 1 });
  });
});

describe('liftPoint', () => {
  const rect = { left: 0, top: 0, width: 1000, height: 400 };

  it('keeps the pressure of the line, not the 0 every pointerup reports', () => {
    // A mouse: 0.5 while the button is down, 0 on the pointerup that ends the stroke.
    const mouse: InkPoint[] = [0, 1, 2, 3, 4].map((i) => ({
      x: 100 + i * 10,
      y: 100,
      time: i * 16,
      pressure: 0.5,
    }));
    const lifted = liftPoint(150, 100, rect, 80, mouse);
    expect(lifted).toEqual({ x: 150, y: 100, time: 80, pressure: 0.5 });
    expect(hasRealPressure([...mouse, lifted!])).toBe(false);
  });

  it('keeps a stylus pressure that varies, and adds none where there was none', () => {
    const pen: InkPoint[] = [
      { x: 0, y: 0, time: 0, pressure: 0.2 },
      { x: 10, y: 0, time: 10, pressure: 0.7 },
    ];
    expect(liftPoint(20, 0, rect, 20, pen)).toEqual({ x: 20, y: 0, time: 20, pressure: 0.7 });
    expect(liftPoint(20, 0, rect, 20, [{ x: 0, y: 0, time: 0 }])).toEqual({
      x: 20,
      y: 0,
      time: 20,
    });
    expect(liftPoint(Number.NaN, 0, rect, 20, pen)).toBeNull();
  });
});

describe('exportSize', () => {
  it('scales the box to the chosen height, keeping its proportions', () => {
    expect(exportSize({ x: 0, y: 0, width: 500, height: 100 }, 200)).toEqual({
      width: 1000,
      height: 200,
      scale: 2,
      narrowed: false,
    });
  });

  it('narrows a very wide signature to the widest canvas every phone can draw', () => {
    const size = exportSize({ x: 0, y: 0, width: 3000, height: 50 }, 800);
    expect(size.width).toBe(MOST_PIXELS_ACROSS);
    expect(size.height).toBe(68);
    expect(size.narrowed).toBe(true);
  });

  it('never gives a side of zero pixels', () => {
    expect(exportSize({ x: 0, y: 0, width: 0.001, height: 10 }, 100).width).toBe(1);
  });
});

describe('exportPlan and signatureSvg', () => {
  it('refuses an empty drawing in words', () => {
    expect(() => exportPlan([], PEN)).toThrow(ToolError);
    expect(() => exportPlan([], PEN)).toThrow('Draw your signature first.');
  });

  it('trims to the ink plus the margin', () => {
    const plan = exportPlan(drawing(line(100, 400, 200)), { ...PEN, vary: false });
    const half = penStyle({ thickness: 4, vary: false }).size / 2;
    expect(plan.box.x).toBeCloseTo(100 - half - MARGIN, 1);
    expect(plan.box.y).toBeCloseTo(200 - half - MARGIN, 1);
    expect(plan.box.width).toBeCloseTo(300 + 2 * half + 2 * MARGIN, 1);
    expect(plan.height).toBe(200);
    expect(plan.width).toBe(Math.round(plan.box.width * (200 / plan.box.height)));
    expect(plan.paths).toHaveLength(1);
  });

  it('writes a standalone SVG with one filled path per stroke', () => {
    const plan = exportPlan(drawing(line(100, 300, 150), [{ x: 320, y: 160, time: 0 }]), {
      ...PEN,
      ink: 'black',
      pngHeight: '400',
    });
    const svg = signatureSvg(plan);
    expect(svg.startsWith('<svg xmlns="http://www.w3.org/2000/svg"')).toBe(true);
    expect(svg).toContain(`width="${plan.width}" height="400"`);
    expect(svg.match(/<path fill="#000000" d="M[^"]+Z"\/>/g)).toHaveLength(2);
    expect(svg).toMatch(/viewBox="-?[\d.]+ -?[\d.]+ [\d.]+ [\d.]+"/);
    expect(svg).not.toMatch(/NaN|Infinity|undefined/);
    expect(svg.trimEnd().endsWith('</svg>')).toBe(true);
  });

  it('follows the thickness without redrawing: the same strokes, a wider pen', () => {
    const strokes = drawing(line(100, 400, 200));
    const thin = exportPlan(strokes, { ...PEN, thickness: 1 });
    const thick = exportPlan(strokes, { ...PEN, thickness: 10 });
    expect(thick.box.height).toBeGreaterThan(thin.box.height);
  });

  it('handles a busy signature of many long strokes quickly', () => {
    const strokes = drawing(
      ...Array.from({ length: 60 }, (_, i) =>
        Array.from({ length: 400 }, (__, k) => ({
          x: 20 + k * 2,
          y: 50 + i * 5 + 20 * Math.sin(k / 9),
          time: k * 4,
          pressure: 0.3 + 0.5 * Math.abs(Math.sin(k / 30)),
        })),
      ),
    );
    const started = performance.now();
    const svg = signatureSvg(exportPlan(strokes, PEN));
    expect(performance.now() - started).toBeLessThan(3000);
    expect(svg.match(/<path /g)).toHaveLength(60);
  });
});
