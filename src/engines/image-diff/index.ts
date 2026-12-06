/**
 * Image difference engine: which pixels of two same-sized RGBA pictures differ, by how much, and
 * a map that shows where. Pure and synchronous, so it runs in a worker. See README.md.
 */

import { ToolError } from '@/lib/errors';
import { s } from './strings';

export type Rect = { x: number; y: number; width: number; height: number };

export type DiffOptions = {
  /** Largest per-channel difference (0 to 255) still counted as the same. Default 0: exact. */
  tolerance?: number;
  /** Called now and then with the fraction done. */
  onProgress?: (fraction: number) => void;
};

export type DiffStats = {
  width: number;
  height: number;
  /** Pixels compared: width × height. */
  total: number;
  /** Pixels whose difference is over the tolerance. */
  changed: number;
  /** Largest per-channel difference anywhere, 0 to 255. */
  maxDelta: number;
  /** Mean per-pixel difference, 0 to 255. */
  meanDelta: number;
  /** The smallest rectangle holding every changed pixel, or null when none changed. */
  bounds: Rect | null;
};

export type DiffResult = DiffStats & {
  /** RGBA, width × height: changed pixels in solid magenta, the rest a faint grey copy of `a`. */
  map: Uint8ClampedArray;
};

/** The highlight for a changed pixel: magenta, which reads on light and dark content alike. */
export const CHANGED_RGB = [236, 0, 140] as const;
/** How much of the first picture shows through in unchanged areas (0 to 1). */
const GHOST = 0.28;
const ROWS_PER_REPORT = 64;

/**
 * Difference between two RGBA pixels as seen on a white page: each colour channel is composited
 * over white first (two fully transparent pixels look the same whatever colour they hold), and the
 * alpha difference counts too. 0 to 255.
 */
export function pixelDelta(
  a: ArrayLike<number>,
  aIndex: number,
  b: ArrayLike<number>,
  bIndex: number,
): number {
  const alphaA = a[aIndex + 3]!;
  const alphaB = b[bIndex + 3]!;
  let delta = Math.abs(alphaA - alphaB);
  for (let channel = 0; channel < 3; channel++) {
    const overWhiteA = 255 - ((255 - a[aIndex + channel]!) * alphaA) / 255;
    const overWhiteB = 255 - ((255 - b[bIndex + channel]!) * alphaB) / 255;
    const d = Math.round(Math.abs(overWhiteA - overWhiteB));
    if (d > delta) delta = d;
  }
  return delta;
}

/** Compares two same-sized RGBA pictures pixel by pixel. */
export function diffPixels(
  a: Uint8ClampedArray,
  b: Uint8ClampedArray,
  width: number,
  height: number,
  options: DiffOptions = {},
): DiffResult {
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1) {
    throw new ToolError(s.badSize);
  }
  const length = width * height * 4;
  if (a.length !== length || b.length !== length) throw new ToolError(s.badData);
  const tolerance = options.tolerance ?? 0;
  if (!Number.isInteger(tolerance) || tolerance < 0 || tolerance > 255) {
    throw new ToolError(s.badTolerance);
  }

  const map = new Uint8ClampedArray(length);
  let changed = 0;
  let maxDelta = 0;
  let sum = 0;
  let minX = width;
  let minY = height;
  let maxX = -1;
  let maxY = -1;
  for (let y = 0; y < height; y++) {
    if (options.onProgress && y % ROWS_PER_REPORT === 0) options.onProgress(y / height);
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      const delta = pixelDelta(a, i, b, i);
      sum += delta;
      if (delta > maxDelta) maxDelta = delta;
      if (delta > tolerance) {
        changed++;
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
        map[i] = CHANGED_RGB[0];
        map[i + 1] = CHANGED_RGB[1];
        map[i + 2] = CHANGED_RGB[2];
      } else {
        const alpha = a[i + 3]! / 255;
        const luma =
          255 - (255 - (0.2126 * a[i]! + 0.7152 * a[i + 1]! + 0.0722 * a[i + 2]!)) * alpha;
        const ghost = 255 - (255 - luma) * GHOST;
        map[i] = ghost;
        map[i + 1] = ghost;
        map[i + 2] = ghost;
      }
      map[i + 3] = 255;
    }
  }
  options.onProgress?.(1);
  return {
    width,
    height,
    total: width * height,
    changed,
    maxDelta,
    meanDelta: sum / (width * height),
    bounds: changed ? { x: minX, y: minY, width: maxX - minX + 1, height: maxY - minY + 1 } : null,
    map,
  };
}
