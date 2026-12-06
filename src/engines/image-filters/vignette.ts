import { clampNumber, type Pixels } from './pixels';

/**
 * How far a pixel's centre is from the picture's centre, on an oval that follows the picture's
 * shape: 0 at the centre, 1 at the corners, about 0.71 at the middle of each side.
 */
function offsets(length: number): Float64Array {
  const half = length / 2;
  const squares = new Float64Array(length);
  for (let k = 0; k < length; k++) {
    const n = (k + 0.5 - half) / half;
    squares[k] = (n * n) / 2;
  }
  return squares;
}

function ease(distance: number, inner: number, falloff: number): number {
  if (distance <= inner) return 0;
  if (falloff === 0) return 1;
  const t = Math.min(1, (distance - inner) / falloff);
  return t * t * (3 - 2 * t);
}

/**
 * How strongly a pixel `distance` from the centre (0 centre, 1 corner) is affected: 0 inside the
 * clear centre, 1 past the falloff, eased in between (smoothstep). Size and softness in percent.
 */
export function vignetteWeight(distance: number, size: number, softness: number): number {
  return ease(
    distance,
    clampNumber(size, 0, 100, 50) / 100,
    clampNumber(softness, 0, 100, 50) / 100,
  );
}

/**
 * Darkens (or, with `light`, lightens) the picture toward its edges. `size` is the radius of the
 * untouched centre and `softness` the width of the falloff, both as a percentage of the distance
 * from the centre to a corner; `amount` is how far the outermost pixels move toward black or
 * white. Plain arithmetic on the stored values, so every browser gives the same pixels.
 */
export function applyVignette(
  pixels: Pixels,
  amount: number,
  size: number,
  softness: number,
  light: boolean,
): Pixels {
  const strength = clampNumber(amount, 0, 100, 0) / 100;
  if (strength === 0) return pixels;
  const inner = clampNumber(size, 0, 100, 50) / 100;
  const falloff = clampNumber(softness, 0, 100, 50) / 100;
  const { data, width, height } = pixels;
  const columns = offsets(width);
  const rows = offsets(height);
  for (let row = 0; row < height; row++) {
    const dy = rows[row]!;
    for (let col = 0; col < width; col++) {
      const weight = ease(Math.sqrt(columns[col]! + dy), inner, falloff) * strength;
      if (weight === 0) continue;
      const i = (row * width + col) * 4;
      for (let channel = i; channel < i + 3; channel++) {
        const value = data[channel]!;
        data[channel] = light ? value + (255 - value) * weight : value * (1 - weight);
      }
    }
  }
  return pixels;
}
