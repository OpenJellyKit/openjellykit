/**
 * Gaussian blur approximated by three box blurs, each done with a running sum, so the cost per
 * pixel does not grow with the radius. Three passes of the right widths come within a few per cent
 * of a true Gaussian of the same standard deviation.
 */

/** Odd box widths whose three passes together have a variance close to `sigma`². */
export function boxWidths(sigma: number, passes = 3): number[] {
  if (!(sigma > 0)) return Array.from({ length: passes }, () => 1);
  const ideal = Math.sqrt((12 * sigma * sigma) / passes + 1);
  let lower = Math.floor(ideal);
  if (lower % 2 === 0) lower -= 1;
  const upper = lower + 2;
  const lowerCount = Math.round(
    (12 * sigma * sigma - passes * lower * lower - 4 * passes * lower - 3 * passes) /
      (-4 * lower - 4),
  );
  return Array.from({ length: passes }, (_, i) => (i < lowerCount ? lower : upper));
}

/** One horizontal box pass in Float32; edges repeat the outermost pixel. */
function passRows(src: Float32Array, dst: Float32Array, w: number, h: number, r: number): void {
  const invSpan = 1 / (2 * r + 1);
  const last = w - 1;
  if (w > 2 * r) {
    const midEnd = w - r - 1;
    for (let y = 0; y < h; y++) {
      const row = y * w;
      const firstVal = src[row]!;
      const lastVal = src[row + last]!;
      let sum = (r + 1) * firstVal;
      for (let k = 1; k <= r; k++) sum += src[row + k]!;
      for (let x = 0; x < r; x++) {
        dst[row + x] = sum * invSpan;
        sum += src[row + x + r + 1]! - firstVal;
      }
      for (let x = r; x < midEnd; x++) {
        dst[row + x] = sum * invSpan;
        sum += src[row + x + r + 1]! - src[row + x - r]!;
      }
      for (let x = midEnd; x < w; x++) {
        dst[row + x] = sum * invSpan;
        sum += lastVal - src[row + x - r]!;
      }
    }
    return;
  }
  for (let y = 0; y < h; y++) {
    const row = y * w;
    let sum = (r + 1) * src[row]!;
    for (let k = 1; k <= r; k++) sum += src[row + Math.min(k, last)]!;
    for (let x = 0; x < w; x++) {
      dst[row + x] = sum * invSpan;
      sum += src[row + Math.min(x + r + 1, last)]! - src[row + Math.max(x - r, 0)]!;
    }
  }
}

/** One vertical box pass in Float32, scanned row-by-row for cache locality; edges repeat. */
function passColumns(
  src: Float32Array,
  dst: Float32Array,
  w: number,
  h: number,
  r: number,
  sums: Float64Array,
): void {
  const invSpan = 1 / (2 * r + 1);
  const last = h - 1;
  const rPlus1 = r + 1;
  for (let x = 0; x < w; x++) sums[x] = rPlus1 * src[x]!;
  for (let k = 1; k <= r; k++) {
    const row = Math.min(k, last) * w;
    for (let x = 0; x < w; x++) sums[x]! += src[row + x]!;
  }
  if (h > 2 * r) {
    const midEnd = h - r - 1;
    for (let y = 0; y < r; y++) {
      const dstRow = y * w;
      const addRow = (y + r + 1) * w;
      for (let x = 0; x < w; x++) {
        dst[dstRow + x] = sums[x]! * invSpan;
        sums[x]! += src[addRow + x]! - src[x]!;
      }
    }
    for (let y = r; y < midEnd; y++) {
      const dstRow = y * w;
      const addRow = (y + r + 1) * w;
      const subRow = (y - r) * w;
      for (let x = 0; x < w; x++) {
        dst[dstRow + x] = sums[x]! * invSpan;
        sums[x]! += src[addRow + x]! - src[subRow + x]!;
      }
    }
    const lastRow = last * w;
    for (let y = midEnd; y < h; y++) {
      const dstRow = y * w;
      const subRow = (y - r) * w;
      for (let x = 0; x < w; x++) {
        dst[dstRow + x] = sums[x]! * invSpan;
        sums[x]! += src[lastRow + x]! - src[subRow + x]!;
      }
    }
    return;
  }
  for (let y = 0; y < h; y++) {
    const dstRow = y * w;
    const addRow = Math.min(y + r + 1, last) * w;
    const subRow = Math.max(y - r, 0) * w;
    for (let x = 0; x < w; x++) {
      dst[dstRow + x] = sums[x]! * invSpan;
      sums[x]! += src[addRow + x]! - src[subRow + x]!;
    }
  }
}

/** A blurred copy of one float channel plane (`w` × `h`), keeping full precision across passes. */
export function blurPlaneFloat(
  plane: Float32Array,
  w: number,
  h: number,
  sigma: number,
  scratch?: Float32Array,
): Float32Array {
  const out = new Float32Array(plane);
  if (!(sigma > 0) || w === 0 || h === 0) return out;
  const tmp = scratch && scratch.length >= plane.length ? scratch : new Float32Array(plane.length);
  const colSums = new Float64Array(w);
  for (const width of boxWidths(sigma)) {
    const r = (width - 1) / 2;
    if (r === 0) continue;
    passRows(out, tmp, w, h, r);
    passColumns(tmp, out, w, h, r, colSums);
  }
  return out;
}

/** A blurred copy of one channel plane (`w` × `h` bytes). */
export function blurPlane(
  plane: Uint8ClampedArray,
  w: number,
  h: number,
  sigma: number,
): Uint8ClampedArray {
  const len = plane.length;
  if (!(sigma > 0) || w === 0 || h === 0) return new Uint8ClampedArray(plane);
  const floatIn = new Float32Array(len);
  for (let i = 0; i < len; i++) floatIn[i] = plane[i]!;
  const blurred = blurPlaneFloat(floatIn, w, h, sigma);
  const out = new Uint8ClampedArray(len);
  for (let i = 0; i < len; i++) out[i] = Math.round(blurred[i]!);
  return out;
}
