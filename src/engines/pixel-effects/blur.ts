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

/** One horizontal box pass; edges repeat the outermost pixel. */
function passRows(src: Uint8ClampedArray, dst: Uint8ClampedArray, w: number, h: number, r: number) {
  const span = 2 * r + 1;
  const last = w - 1;
  for (let y = 0; y < h; y++) {
    const row = y * w;
    let sum = (r + 1) * (src[row] ?? 0);
    for (let k = 1; k <= r; k++) sum += src[row + Math.min(k, last)] ?? 0;
    for (let x = 0; x < w; x++) {
      dst[row + x] = sum / span;
      sum += (src[row + Math.min(x + r + 1, last)] ?? 0) - (src[row + Math.max(x - r, 0)] ?? 0);
    }
  }
}

/** One vertical box pass; edges repeat the outermost pixel. */
function passColumns(
  src: Uint8ClampedArray,
  dst: Uint8ClampedArray,
  w: number,
  h: number,
  r: number,
) {
  const span = 2 * r + 1;
  const last = h - 1;
  for (let x = 0; x < w; x++) {
    let sum = (r + 1) * (src[x] ?? 0);
    for (let k = 1; k <= r; k++) sum += src[Math.min(k, last) * w + x] ?? 0;
    for (let y = 0; y < h; y++) {
      dst[y * w + x] = sum / span;
      sum += (src[Math.min(y + r + 1, last) * w + x] ?? 0) - (src[Math.max(y - r, 0) * w + x] ?? 0);
    }
  }
}

/** A blurred copy of one channel plane (`w` × `h` bytes). */
export function blurPlane(
  plane: Uint8ClampedArray,
  w: number,
  h: number,
  sigma: number,
): Uint8ClampedArray {
  const out = new Uint8ClampedArray(plane);
  if (!(sigma > 0) || w === 0 || h === 0) return out;
  const tmp = new Uint8ClampedArray(plane.length);
  for (const width of boxWidths(sigma)) {
    const r = (width - 1) / 2;
    if (r === 0) continue;
    passRows(out, tmp, w, h, r);
    passColumns(tmp, out, w, h, r);
  }
  return out;
}
