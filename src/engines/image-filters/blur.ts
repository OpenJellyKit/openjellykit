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

const LINEAR_MAX = 4095 * 16; // 65520: exact multiple of 16 matching the 4096-entry decode LUT

/** Precomputed 256-entry sRGB uint8 -> 16-bit linear light LUT (0..65520). */
const SRGB_TO_LINEAR16 = new Uint16Array(256);
for (let i = 0; i < 256; i++) {
  const x = i / 255;
  const lin = x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
  SRGB_TO_LINEAR16[i] = Math.round(lin * LINEAR_MAX);
}

/** Precomputed 4096-entry 12-bit linear light -> sRGB uint8 LUT. */
const LINEAR12_TO_SRGB = new Uint8Array(4096);
for (let i = 0; i < 4096; i++) {
  const lin = i / 4095;
  const srgb = lin <= 0.0031308 ? lin * 12.92 : 1.055 * lin ** (1 / 2.4) - 0.055;
  LINEAR12_TO_SRGB[i] = Math.min(255, Math.max(0, Math.round(srgb * 255)));
}

type PlaneBuffer = Uint16Array | Uint32Array;

/** One box pass along rows (step 1) or columns (step width), edges extended. */
function boxPass(
  source: PlaneBuffer,
  target: PlaneBuffer,
  width: number,
  height: number,
  radius: number,
  horizontal: boolean,
): void {
  const lines = horizontal ? height : width;
  const length = horizontal ? width : height;
  const step = horizontal ? 1 : width;
  const size = 2 * radius + 1;

  if (length > size) {
    const midEnd = length - radius - 1;
    const enterStartOffset = (radius + 1) * step;
    for (let line = 0; line < lines; line++) {
      const start = horizontal ? line * width : line;
      const firstVal = source[start]!;
      const lastVal = source[start + (length - 1) * step]!;

      let sum = firstVal * (radius + 1);
      for (let k = 1; k <= radius; k++) sum += source[start + k * step]!;

      // Left edge: leaving pixel is clamped to `firstVal`, entering pixel is in bounds.
      let outIdx = start;
      let enterIdx = start + enterStartOffset;
      for (let k = 0; k < radius; k++) {
        target[outIdx] = Math.round(sum / size);
        sum += source[enterIdx]! - firstVal;
        outIdx += step;
        enterIdx += step;
      }

      // Branchless interior: both entering and leaving pixels are strictly in bounds.
      let leaveIdx = start;
      for (let k = radius; k < midEnd; k++) {
        target[outIdx] = Math.round(sum / size);
        sum += source[enterIdx]! - source[leaveIdx]!;
        outIdx += step;
        enterIdx += step;
        leaveIdx += step;
      }

      // Right edge: entering pixel is clamped to `lastVal`, leaving pixel is in bounds.
      for (let k = midEnd; k < length; k++) {
        target[outIdx] = Math.round(sum / size);
        sum += lastVal - source[leaveIdx]!;
        outIdx += step;
        leaveIdx += step;
      }
    }
    return;
  }

  // Short scanlines where the kernel spans the whole line (radius >= (length - 1) / 2).
  for (let line = 0; line < lines; line++) {
    const start = horizontal ? line * width : line;
    const firstVal = source[start]!;
    const lastVal = source[start + (length - 1) * step]!;
    let sum = firstVal * (radius + 1);
    for (let k = 1; k <= radius; k++) {
      sum += k < length ? source[start + k * step]! : lastVal;
    }
    let outIdx = start;
    for (let k = 0; k < length; k++) {
      target[outIdx] = Math.round(sum / size);
      const enter = k + radius + 1 < length ? source[start + (k + radius + 1) * step]! : lastVal;
      const leave = k - radius > 0 ? source[start + (k - radius) * step]! : firstVal;
      sum += enter - leave;
      outIdx += step;
    }
  }
}

function blurPlane(
  plane: PlaneBuffer,
  spare: PlaneBuffer,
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
 * Gaussian blur in linear light with standard deviation `radius` in pixels. Colour is decoded to
 * 16-bit linear light and premultiplied by alpha before blurring so neither dark gamma halos nor
 * transparent fringes appear, then encoded back to sRGB via a 4096-entry lookup table.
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

  if (opaque) {
    const plane = new Uint16Array(count);
    const spare = new Uint16Array(count);
    for (let channel = 0; channel < 3; channel++) {
      for (let p = 0; p < count; p++) {
        plane[p] = SRGB_TO_LINEAR16[data[p * 4 + channel]!]!;
      }
      blurPlane(plane, spare, width, height, widths);
      for (let p = 0; p < count; p++) {
        const v = plane[p]!;
        data[p * 4 + channel] = LINEAR12_TO_SRGB[v >= LINEAR_MAX ? 4095 : (v + 8) >> 4]!;
      }
    }
    return pixels;
  }

  const alphaSpare = new Uint16Array(count);
  blurPlane(alpha, alphaSpare, width, height, widths);

  // Store linear16 * alpha8 in Uint32Array so low-alpha dark colours never lose precision.
  const plane = new Uint32Array(count);
  const spare = new Uint32Array(count);
  for (let channel = 0; channel < 3; channel++) {
    for (let p = 0; p < count; p++) {
      const i = p * 4;
      plane[p] = SRGB_TO_LINEAR16[data[i + channel]!]! * data[i + 3]!;
    }
    blurPlane(plane, spare, width, height, widths);
    for (let p = 0; p < count; p++) {
      const i = p * 4 + channel;
      const a = alpha[p]!;
      if (a === 0) {
        data[i] = 0;
      } else {
        const lin16 = (plane[p]! * 256) / a;
        const idx = lin16 >= LINEAR_MAX ? 4095 : Math.round(lin16 / 16);
        data[i] = LINEAR12_TO_SRGB[idx]!;
      }
    }
  }
  for (let p = 0; p < count; p++) data[p * 4 + 3] = (alpha[p]! + 128) >> 8;
  return pixels;
}
