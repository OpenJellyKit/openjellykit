import { seededRandom } from '@/engines/css-effects';
import { ToolError } from '@/lib/errors';
import { code } from '@/lib/strings';
import type { Options } from './options';
import { s } from './strings';

/** The largest side any browser draws, and iOS Safari's total-pixel ceiling. */
export const MAX_SIDE = 8192;
export const MAX_PIXELS = 4096 * 4096;

const PRESETS: Record<Exclude<Options['size'], 'custom'>, readonly [number, number]> = {
  'desktop-hd': [1920, 1080],
  'desktop-qhd': [2560, 1440],
  'desktop-4k': [3840, 2160],
  phone: [1080, 1920],
  'phone-tall': [1179, 2556],
  square: [2048, 2048],
  banner: [1500, 500],
};

export type Size = { width: number; height: number };

/** The size asked for, before any check. */
export function requestedSize(options: Options): Size {
  if (options.size === 'custom') {
    return {
      width: Math.round(options.width) || 1,
      height: Math.round(options.height) || 1,
    };
  }
  const [width, height] = PRESETS[options.size];
  return { width, height };
}

export function isDrawable({ width, height }: Size): boolean {
  return (
    width >= 1 &&
    height >= 1 &&
    width <= MAX_SIDE &&
    height <= MAX_SIDE &&
    width * height <= MAX_PIXELS
  );
}

/** A size the canvas can always take. Never throws; `assertDrawable` reports the problem. */
export function canvasSize(options: Options): Size {
  const size = requestedSize(options);
  return isDrawable(size) ? size : { width: 1920, height: 1080 };
}

export function assertDrawable(options: Options): Size {
  const size = requestedSize(options);
  if (!isDrawable(size)) throw new ToolError(s.tooLarge(size.width, size.height));
  return size;
}

/** The colors in use for gradient and mesh styles. */
export function palette(options: Options): string[] {
  const count = Math.min(4, Math.max(2, Number(options.colors) || 2));
  return [options.color1, options.color2, options.color3, options.color4].slice(0, count);
}

/**
 * Where a CSS-style linear gradient starts and ends inside a box: 0° points up,
 * 90° right, and the line is long enough that the corners get the end colors.
 */
export function gradientLine(
  width: number,
  height: number,
  angleDeg: number,
): { x0: number; y0: number; x1: number; y1: number } {
  const radians = (angleDeg * Math.PI) / 180;
  const dx = Math.sin(radians);
  const dy = -Math.cos(radians);
  const half = (Math.abs(width * dx) + Math.abs(height * dy)) / 2;
  const cx = width / 2;
  const cy = height / 2;
  const round = (value: number) => Math.round(value * 1000) / 1000 + 0;
  return {
    x0: round(cx - dx * half),
    y0: round(cy - dy * half),
    x1: round(cx + dx * half),
    y1: round(cy + dy * half),
  };
}

export type MeshPoint = { x: number; y: number; radius: number; color: string };

/**
 * Soft color spots for the mesh style, as fractions of the canvas. Each color
 * gets one spot; spots are spread over a grid of cells so two rarely overlap
 * completely, then jittered within their cell.
 */
export function meshPoints(colors: readonly string[], seed: number): MeshPoint[] {
  const next = seededRandom(Math.round(seed) || 1);
  // Fisher–Yates, so the order is the same in every browser for a given seed.
  const cells = [0, 1, 2, 3];
  for (let index = cells.length - 1; index > 0; index -= 1) {
    const other = Math.floor(next() * (index + 1));
    [cells[index], cells[other]] = [cells[other] ?? 0, cells[index] ?? 0];
  }
  return colors.map((color, index) => {
    const cell = cells[index % 4] ?? 0;
    const column = cell % 2;
    const row = Math.floor(cell / 2);
    return {
      x: (column + 0.15 + next() * 0.7) / 2,
      y: (row + 0.15 + next() * 0.7) / 2,
      radius: 0.55 + next() * 0.35,
      color,
    };
  });
}

/**
 * A square of grey noise as RGBA bytes, ready for ImageData. Every pixel has
 * the same opacity, set by the amount; only its lightness is random.
 */
export function noiseTile(size: number, amount: number, seed = 1): Uint8ClampedArray<ArrayBuffer> {
  const side = Math.max(1, Math.min(1024, Math.round(size)));
  const alpha = Math.round((Math.min(100, Math.max(0, amount)) / 100) * 0.5 * 255);
  const next = seededRandom(seed);
  const pixels = new Uint8ClampedArray(side * side * 4);
  for (let index = 0; index < pixels.length; index += 4) {
    const value = Math.floor(next() * 256);
    pixels[index] = value;
    pixels[index + 1] = value;
    pixels[index + 2] = value;
    pixels[index + 3] = alpha;
  }
  return pixels;
}

export type Shape =
  | { type: 'rect'; x: number; y: number; width: number; height: number }
  | { type: 'circle'; cx: number; cy: number; r: number };

/** One repeating tile of the pattern style: its side and what to paint in it. */
export function patternTile(options: Options): { tile: number; shapes: Shape[] } {
  const spacing = Math.max(8, Math.min(400, Math.round(options.spacing)));
  const mark = Math.max(1, Math.min(spacing - 1, Math.round(options.mark)));
  switch (options.pattern) {
    case 'dots':
      return {
        tile: spacing,
        shapes: [{ type: 'circle', cx: spacing / 2, cy: spacing / 2, r: mark / 2 }],
      };
    case 'grid':
      return {
        tile: spacing,
        shapes: [
          { type: 'rect', x: 0, y: 0, width: spacing, height: mark },
          { type: 'rect', x: 0, y: 0, width: mark, height: spacing },
        ],
      };
    case 'stripes':
      return {
        tile: spacing,
        shapes: [{ type: 'rect', x: 0, y: 0, width: mark, height: spacing }],
      };
    case 'checks':
      return {
        tile: spacing * 2,
        shapes: [
          { type: 'rect', x: 0, y: 0, width: spacing, height: spacing },
          { type: 'rect', x: spacing, y: spacing, width: spacing, height: spacing },
        ],
      };
  }
}

export function filename(options: Options): string {
  const { width, height } = requestedSize(options);
  return code`background-${options.kind}-${width}x${height}`;
}
