import { clampNumber, seededRandom, type Pixels } from './pixels';

/** Standard deviation, in levels, of the grain at amount 100. */
export const GRAIN_SIGMA_AT_FULL = 40;
export const MAX_GRAIN_SIZE = 16;

/** Roughly normal noise with mean 0 and standard deviation 1 (sum of three uniforms). */
function noisePlane(columns: number, rows: number, random: () => number): Float32Array {
  const plane = new Float32Array(columns * rows);
  for (let k = 0; k < plane.length; k++) plane[k] = (random() + random() + random() - 1.5) * 2;
  return plane;
}

/**
 * Adds film-like noise. `size` is the grain's size in pixels: noise is drawn on a grid that
 * coarse and smoothed between grid points, so larger grain is softer as well as bigger. With
 * `color`, each channel gets its own noise; without, one value moves all three. The same `seed`
 * always gives the same grain.
 */
export function applyGrain(
  pixels: Pixels,
  amount: number,
  size: number,
  color: boolean,
  seed = 1,
): Pixels {
  const sigma = (clampNumber(amount, 0, 100, 0) / 100) * GRAIN_SIGMA_AT_FULL;
  if (sigma === 0) return pixels;
  const cell = Math.round(clampNumber(size, 1, MAX_GRAIN_SIZE, 1));
  const { data, width, height } = pixels;
  const columns = Math.ceil(width / cell) + 1;
  const rows = Math.ceil(height / cell) + 1;
  const random = seededRandom(seed);
  const planes = color
    ? [
        noisePlane(columns, rows, random),
        noisePlane(columns, rows, random),
        noisePlane(columns, rows, random),
      ]
    : [noisePlane(columns, rows, random)];
  // Interpolating between grid points narrows the spread; dividing by this restores it.
  const spread = cell === 1 ? 1 : Math.sqrt(4 / 9);
  for (let row = 0; row < height; row++) {
    const fy = row / cell;
    const gy = Math.floor(fy);
    const ty = fy - gy;
    for (let col = 0; col < width; col++) {
      const fx = col / cell;
      const gx = Math.floor(fx);
      const tx = fx - gx;
      const i = (row * width + col) * 4;
      const a = gy * columns + gx;
      for (let channel = 0; channel < 3; channel++) {
        const plane = planes[color ? channel : 0]!;
        const top = plane[a]! + (plane[a + 1]! - plane[a]!) * tx;
        const bottom = plane[a + columns]! + (plane[a + columns + 1]! - plane[a + columns]!) * tx;
        const n = (top + (bottom - top) * ty) / spread;
        data[i + channel] = data[i + channel]! + n * sigma;
      }
    }
  }
  return pixels;
}
