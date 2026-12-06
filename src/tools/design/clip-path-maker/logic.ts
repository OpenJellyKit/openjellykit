import { num } from '@/engines/css-effects';
import { ToolError } from '@/lib/errors';
import { code } from '@/lib/strings';
import type { Options } from './options';
import { s } from './strings';

/** A point in percent of the element's box: x across, y down. */
export type Point = [number, number];

export const MAX_POINTS = 64;
/** Points may sit outside the box (CSS allows it), but not absurdly far. */
export const MIN_PERCENT = -100;
export const MAX_PERCENT = 200;
/** The longest side of the preview, so a large photo stays quick to redraw. */
export const MAX_PREVIEW_SIDE = 1200;
export const SAMPLE_SIZE = { width: 800, height: 600 };

const round2 = (value: number) => Math.round(value * 100) / 100;

/** A regular polygon with `sides` corners, the first pointing straight up, inscribed in the box. */
export function regularPolygon(sides: number, inner?: number): Point[] {
  const points: Point[] = [];
  const steps = inner === undefined ? sides : sides * 2;
  for (let index = 0; index < steps; index += 1) {
    const angle = -Math.PI / 2 + (2 * Math.PI * index) / steps;
    const reach = inner !== undefined && index % 2 === 1 ? inner : 1;
    points.push([
      round2(50 + 50 * reach * Math.cos(angle)),
      round2(50 + 50 * reach * Math.sin(angle)),
    ]);
  }
  return points;
}

export const PRESETS: Record<Exclude<Options['preset'], 'custom'>, Point[]> = {
  triangle: [
    [50, 0],
    [100, 100],
    [0, 100],
  ],
  rhombus: [
    [50, 0],
    [100, 50],
    [50, 100],
    [0, 50],
  ],
  trapezoid: [
    [20, 0],
    [80, 0],
    [100, 100],
    [0, 100],
  ],
  parallelogram: [
    [25, 0],
    [100, 0],
    [75, 100],
    [0, 100],
  ],
  pentagon: regularPolygon(5),
  hexagon: [
    [25, 0],
    [75, 0],
    [100, 50],
    [75, 100],
    [25, 100],
    [0, 50],
  ],
  octagon: [
    [30, 0],
    [70, 0],
    [100, 30],
    [100, 70],
    [70, 100],
    [30, 100],
    [0, 70],
    [0, 30],
  ],
  // A five-pointed star whose inner corners lie on its own lines: r = sin 18° / sin 126°.
  star: regularPolygon(5, Math.sin(Math.PI / 10) / Math.sin((7 * Math.PI) / 10)),
  cross: [
    [35, 0],
    [65, 0],
    [65, 35],
    [100, 35],
    [100, 65],
    [65, 65],
    [65, 100],
    [35, 100],
    [35, 65],
    [0, 65],
    [0, 35],
    [35, 35],
  ],
  arrow: [
    [0, 30],
    [60, 30],
    [60, 0],
    [100, 50],
    [60, 100],
    [60, 70],
    [0, 70],
  ],
  chevron: [
    [0, 0],
    [75, 0],
    [100, 50],
    [75, 100],
    [0, 100],
    [25, 50],
  ],
  bubble: [
    [0, 0],
    [100, 0],
    [100, 75],
    [40, 75],
    [20, 100],
    [20, 75],
    [0, 75],
  ],
};

const POINT = /^(-?\d+(?:\.\d+)?)%?\s+(-?\d+(?:\.\d+)?)%?$/;

/** Reads "50% 0%, 100% 100%, 0% 100%" (the % signs are optional). Throws a ToolError on a bad pair. */
export function parsePoints(text: string): Point[] {
  const parts = text
    .replace(/^\s*polygon\(\s*/i, '')
    .replace(/\)\s*;?\s*$/, '')
    .split(',')
    .map((part) => part.trim())
    .filter((part) => part !== '');
  if (parts.length === 0) throw new ToolError(s.noPoints);
  if (parts.length > MAX_POINTS) throw new ToolError(s.tooManyPoints(MAX_POINTS));
  const points = parts.map((part): Point => {
    const match = POINT.exec(part.replace(/\s+/g, ' '));
    if (!match) throw new ToolError(s.badPoint(part));
    const x = Number(match[1]);
    const y = Number(match[2]);
    for (const value of [x, y]) {
      if (!(value >= MIN_PERCENT && value <= MAX_PERCENT)) {
        throw new ToolError(s.outOfRange(part, MIN_PERCENT, MAX_PERCENT));
      }
    }
    return [x, y];
  });
  if (points.length < 3) throw new ToolError(s.tooFewPoints(points.length));
  return points;
}

export function polygonPoints(options: Options): Point[] {
  return options.preset === 'custom' ? parsePoints(options.points) : PRESETS[options.preset];
}

const pct = (value: number) => code`${num(value)}%`;
const clampPct = (value: number) => Math.min(100, Math.max(0, Number.isFinite(value) ? value : 0));

/** The basic-shape function for the CSS clip-path property. */
export function clipPathValue(options: Options): string {
  switch (options.shape) {
    case 'circle':
      return code`circle(${pct(clampPct(options.radius))} at ${pct(clampPct(options.centerX))} ${pct(clampPct(options.centerY))})`;
    case 'ellipse':
      return code`ellipse(${pct(clampPct(options.radiusX))} ${pct(clampPct(options.radiusY))} at ${pct(clampPct(options.centerX))} ${pct(clampPct(options.centerY))})`;
    case 'inset': {
      const sides = [options.top, options.right, options.bottom, options.left].map(clampPct);
      const round = Math.max(0, Math.round(options.round));
      const corners = round > 0 ? code` round ${round}px` : '';
      return code`inset(${sides.map(pct).join(' ')}${corners})`;
    }
    default:
      return code`polygon(${polygonPoints(options)
        .map(([x, y]) => code`${pct(x)} ${pct(y)}`)
        .join(', ')})`;
  }
}

export function buildCss(options: Options): string {
  return code`.clipped {\n  clip-path: ${clipPathValue(options)};\n}`;
}

/** The shape in pixels on a box of the given size, as a browser resolves the CSS. */
export type Outline =
  | { kind: 'polygon'; points: Point[] }
  | { kind: 'ellipse'; cx: number; cy: number; rx: number; ry: number }
  | { kind: 'rect'; x: number; y: number; width: number; height: number; radius: number };

/** Scales a pair of insets down in proportion when together they would cross. */
function fitPair(a: number, b: number, length: number): [number, number] {
  const total = a + b;
  return total > length && total > 0 ? [(a * length) / total, (b * length) / total] : [a, b];
}

export function outline(options: Options, width: number, height: number): Outline {
  const across = (value: number) => (clampPct(value) / 100) * width;
  const down = (value: number) => (clampPct(value) / 100) * height;
  switch (options.shape) {
    case 'circle': {
      // A percentage radius is measured against the box's diagonal divided by √2.
      const reference = Math.hypot(width, height) / Math.SQRT2;
      const r = (clampPct(options.radius) / 100) * reference;
      return {
        kind: 'ellipse',
        cx: across(options.centerX),
        cy: down(options.centerY),
        rx: r,
        ry: r,
      };
    }
    case 'ellipse':
      return {
        kind: 'ellipse',
        cx: across(options.centerX),
        cy: down(options.centerY),
        rx: across(options.radiusX),
        ry: down(options.radiusY),
      };
    case 'inset': {
      const [top, bottom] = fitPair(down(options.top), down(options.bottom), height);
      const [left, right] = fitPair(across(options.left), across(options.right), width);
      const w = Math.max(0, width - left - right);
      const h = Math.max(0, height - top - bottom);
      const radius = Math.min(Math.max(0, options.round), w / 2, h / 2);
      return { kind: 'rect', x: left, y: top, width: w, height: h, radius };
    }
    default:
      return {
        kind: 'polygon',
        points: polygonPoints(options).map(([x, y]): Point => [
          (x / 100) * width,
          (y / 100) * height,
        ]),
      };
  }
}

/** The preview's size: the image, scaled down to fit, or the built-in sample. */
export function previewSize(source: { width: number; height: number } | null): {
  width: number;
  height: number;
} {
  if (!source || source.width < 1 || source.height < 1) return SAMPLE_SIZE;
  const scale = Math.min(1, MAX_PREVIEW_SIDE / Math.max(source.width, source.height));
  return {
    width: Math.max(1, Math.round(source.width * scale)),
    height: Math.max(1, Math.round(source.height * scale)),
  };
}
