import { clampNumber, type Pixels } from './pixels';

export const MAX_BLUR_RADIUS = 250;

/**
 * Widths of three box blurs whose combined variance is as close as integers allow to σ².
 * Three passes of a box blur are a close approximation to a Gaussian (the central limit theorem
 * at work) and cost the same at any radius.
 */
export function boxWidths(sigma: number, passes = 3): number[] {
  const ideal = Math.sqrt((12 * sigma * sigma) / passes + 1);
  let lower = Math.floor(ideal);
  if (lower % 2 === 0) lower--;
  const upper = lower + 2;
  const lowerCount = Math.round(
    (12 * sigma * sigma - passes * lower * lower - 4 * passes * lower - 3 * passes) /
      (-4 * lower - 4),
  );
  return Array.from({ length: passes }, (_, i) => (i < lowerCount ? lower : upper));
}

/** One box pass along rows (step 1) or columns (step width), edges extended. */
function boxPass(
  source: Uint16Array,
  target: Uint16Array,
  width: number,
  height: number,
  radius: number,
  horizontal: boolean,
): void {
  const lines = horizontal ? height : width;
  const length = horizontal ? width : height;
  const step = horizontal ? 1 : width;
  const size = 2 * radius + 1;
  for (let line = 0; line < lines; line++) {
    const start = horizontal ? line * width : line;
    const last = start + (length - 1) * step;
    const at = (k: number) => source[start + Math.min(length - 1, Math.max(0, k)) * step]!;
    let sum = 0;
    for (let k = -radius; k <= radius; k++) sum += at(k);
    for (let k = 0; k < length; k++) {
      target[start + k * step] = Math.round(sum / size);
      sum +=
        (k + radius + 1 < length ? source[start + (k + radius + 1) * step]! : source[last]!) -
        (k - radius > 0 ? source[start + (k - radius) * step]! : source[start]!);
    }
  }
}

function blurPlane(
  plane: Uint16Array,
  spare: Uint16Array,
  width: number,
  height: number,
  widths: number[],
) {
  for (const w of widths) {
    const radius = (w - 1) / 2;
    if (radius < 1) continue;
    boxPass(plane, spare, width, height, radius, true);
    boxPass(spare, plane, width, height, radius, false);
  }
}

/**
 * Gaussian blur with standard deviation `radius` in pixels. Colour is blurred premultiplied by
 * alpha so transparent pixels do not bleed a dark fringe into their neighbours. Planes are kept
 * at 16 bits (8 bits of headroom) so six passes of rounding do not band smooth gradients.
 */
export function applyBlur(pixels: Pixels, radius: number): Pixels {
  const sigma = clampNumber(radius, 0, MAX_BLUR_RADIUS, 0);
  const { data, width, height } = pixels;
  const count = width * height;
  if (sigma < 0.5 || count === 0) return pixels;
  const widths = boxWidths(sigma);
  const alpha = new Uint16Array(count);
  let opaque = true;
  for (let p = 0; p < count; p++) {
    const a = data[p * 4 + 3]!;
    alpha[p] = a << 8;
    if (a !== 255) opaque = false;
  }
  const plane = new Uint16Array(count);
  const spare = new Uint16Array(count);
  if (!opaque) blurPlane(alpha, spare, width, height, widths);
  for (let channel = 0; channel < 3; channel++) {
    for (let p = 0; p < count; p++) {
      const i = p * 4;
      plane[p] = opaque
        ? data[i + channel]! << 8
        : Math.round((data[i + channel]! * data[i + 3]! * 256) / 255);
    }
    blurPlane(plane, spare, width, height, widths);
    for (let p = 0; p < count; p++) {
      const i = p * 4 + channel;
      if (opaque) data[i] = plane[p]! / 256;
      else {
        const a = alpha[p]!;
        data[i] = a === 0 ? 0 : (plane[p]! * 255) / a;
      }
    }
  }
  if (!opaque) for (let p = 0; p < count; p++) data[p * 4 + 3] = alpha[p]! / 256;
  return pixels;
}
