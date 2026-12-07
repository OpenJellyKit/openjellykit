import { blurPlane, blurPlaneFloat } from './blur';
import { blankLike, clampNumber, LUMA, rowTicker, type Pixels, type Progress } from './pixels';
import { createColorIndexLookup, medianCutRgba } from './quantize';

export type Dither = 'none' | 'diffusion' | 'ordered';

/** One effect and its settings. Out-of-range settings are clamped, never rejected. */
export type Effect =
  /** Each colour channel becomes 255 minus itself; `alpha` inverts transparency as well. */
  | { kind: 'invert'; alpha: boolean }
  /** Hue turned round the colour wheel (HSL), saturation and lightness kept. */
  | { kind: 'hue'; degrees: number }
  /** The CSS / SVG sepia matrix, mixed with the original: 0 to 100 per cent. */
  | { kind: 'sepia'; amount: number }
  /** Each channel reduced to `levels` evenly spaced values, 2 to 64. */
  | { kind: 'posterize'; levels: number }
  /** Channel values above `threshold` (0 to 255) are inverted. */
  | { kind: 'solarize'; threshold: number }
  /** Pure black and white: brightness at or above the cutoff is white. `auto` uses Otsu's method. */
  | { kind: 'threshold'; cutoff: number; auto: boolean; dither: Dither }
  /** Unsharp mask: `amount` per cent (0 to 500), Gaussian `radius` in px, `threshold` 0 to 255. */
  | { kind: 'sharpen'; amount: number; radius: number; threshold: number }
  /** Pencil sketch: grayscale colour-dodged with its own blurred negative. */
  | { kind: 'sketch'; radius: number }
  /** Blocks of `block` px filled with their average; `colors` > 0 limits the palette. */
  | { kind: 'pixelate'; block: number; colors: number };

const INV_255 = 1 / 255;
const ONE_SIXTH = 1 / 6;
const ONE_THIRD = 1 / 3;
const TWO_THIRDS = 2 / 3;

export function invert(pixels: Pixels, alpha = false): Pixels {
  const out = blankLike(pixels);
  const src = pixels.data;
  const dst = out.data;
  const len = src.length;
  if (alpha) {
    for (let i = 0; i < len; i += 4) {
      dst[i] = 255 - (src[i] ?? 0);
      dst[i + 1] = 255 - (src[i + 1] ?? 0);
      dst[i + 2] = 255 - (src[i + 2] ?? 0);
      dst[i + 3] = 255 - (src[i + 3] ?? 0);
    }
  } else {
    for (let i = 0; i < len; i += 4) {
      dst[i] = 255 - (src[i] ?? 0);
      dst[i + 1] = 255 - (src[i + 1] ?? 0);
      dst[i + 2] = 255 - (src[i + 2] ?? 0);
      dst[i + 3] = src[i + 3] ?? 0;
    }
  }
  return out;
}

/** One RGB colour (0 to 255) with its HSL hue turned by `degrees`. */
export function rotateHue(
  r: number,
  g: number,
  b: number,
  degrees: number,
): [number, number, number] {
  const rn = r * INV_255;
  const gn = g * INV_255;
  const bn = b * INV_255;
  const max = rn > gn ? (rn > bn ? rn : bn) : gn > bn ? gn : bn;
  const min = rn < gn ? (rn < bn ? rn : bn) : gn < bn ? gn : bn;
  if (max === min) return [r, g, b];
  const shift = (((degrees / 360) % 1) + 1) % 1;
  if (shift === 0) return [r, g, b];
  const l = (max + min) * 0.5;
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h =
    max === rn
      ? (gn - bn) / d + (gn < bn ? 6 : 0)
      : max === gn
        ? (bn - rn) / d + 2
        : (rn - gn) / d + 4;
  h = h * ONE_SIXTH + shift;
  if (h >= 1) h -= 1;
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  const qp6 = (q - p) * 6;
  let hr = h + ONE_THIRD;
  if (hr > 1) hr -= 1;
  const outR =
    hr < ONE_SIXTH
      ? p + qp6 * hr
      : hr < 0.5
        ? q
        : hr < TWO_THIRDS
          ? p + qp6 * (TWO_THIRDS - hr)
          : p;
  const outG =
    h < ONE_SIXTH ? p + qp6 * h : h < 0.5 ? q : h < TWO_THIRDS ? p + qp6 * (TWO_THIRDS - h) : p;
  let hb = h - ONE_THIRD;
  if (hb < 0) hb += 1;
  const outB =
    hb < ONE_SIXTH
      ? p + qp6 * hb
      : hb < 0.5
        ? q
        : hb < TWO_THIRDS
          ? p + qp6 * (TWO_THIRDS - hb)
          : p;
  return [outR * 255, outG * 255, outB * 255];
}

export function hueShift(pixels: Pixels, degrees: number): Pixels {
  const turn = clampNumber(degrees, -360, 360, 0);
  const out = blankLike(pixels);
  const src = pixels.data;
  const dst = out.data;
  const shift = (((turn / 360) % 1) + 1) % 1;
  if (shift === 0) {
    dst.set(src);
    return out;
  }
  const len = src.length;
  for (let i = 0; i < len; i += 4) {
    const r = src[i] ?? 0;
    const g = src[i + 1] ?? 0;
    const b = src[i + 2] ?? 0;
    const maxByte = r > g ? (r > b ? r : b) : g > b ? g : b;
    const minByte = r < g ? (r < b ? r : b) : g < b ? g : b;
    if (maxByte === minByte) {
      dst[i] = r;
      dst[i + 1] = g;
      dst[i + 2] = b;
      dst[i + 3] = src[i + 3] ?? 0;
      continue;
    }
    const rn = r * INV_255;
    const gn = g * INV_255;
    const bn = b * INV_255;
    const max = maxByte * INV_255;
    const min = minByte * INV_255;
    const l = (max + min) * 0.5;
    const d = max - min;
    const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    let h =
      maxByte === r
        ? (gn - bn) / d + (g < b ? 6 : 0)
        : maxByte === g
          ? (bn - rn) / d + 2
          : (rn - gn) / d + 4;
    h = h * ONE_SIXTH + shift;
    if (h >= 1) h -= 1;
    const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
    const p = 2 * l - q;
    const qp6 = (q - p) * 6;

    let hr = h + ONE_THIRD;
    if (hr > 1) hr -= 1;
    const outR =
      hr < ONE_SIXTH
        ? p + qp6 * hr
        : hr < 0.5
          ? q
          : hr < TWO_THIRDS
            ? p + qp6 * (TWO_THIRDS - hr)
            : p;

    const outG =
      h < ONE_SIXTH ? p + qp6 * h : h < 0.5 ? q : h < TWO_THIRDS ? p + qp6 * (TWO_THIRDS - h) : p;

    let hb = h - ONE_THIRD;
    if (hb < 0) hb += 1;
    const outB =
      hb < ONE_SIXTH
        ? p + qp6 * hb
        : hb < 0.5
          ? q
          : hb < TWO_THIRDS
            ? p + qp6 * (TWO_THIRDS - hb)
            : p;

    dst[i] = outR * 255;
    dst[i + 1] = outG * 255;
    dst[i + 2] = outB * 255;
    dst[i + 3] = src[i + 3] ?? 0;
  }
  return out;
}

export function sepia(pixels: Pixels, amount: number): Pixels {
  const a = clampNumber(amount, 0, 100, 100) / 100;
  const out = blankLike(pixels);
  const src = pixels.data;
  const dst = out.data;
  if (a === 0) {
    dst.set(src);
    return out;
  }
  // Inline 3×3 Filter Effects sepia matrix mixed with identity: zero per-pixel array indexing.
  const invA = 1 - a;
  const m00 = invA + 0.393 * a;
  const m01 = 0.769 * a;
  const m02 = 0.189 * a;
  const m10 = 0.349 * a;
  const m11 = invA + 0.686 * a;
  const m12 = 0.168 * a;
  const m20 = 0.272 * a;
  const m21 = 0.534 * a;
  const m22 = invA + 0.131 * a;
  const len = src.length;
  for (let i = 0; i < len; i += 4) {
    const r = src[i] ?? 0;
    const g = src[i + 1] ?? 0;
    const b = src[i + 2] ?? 0;
    dst[i] = m00 * r + m01 * g + m02 * b;
    dst[i + 1] = m10 * r + m11 * g + m12 * b;
    dst[i + 2] = m20 * r + m21 * g + m22 * b;
    dst[i + 3] = src[i + 3] ?? 0;
  }
  return out;
}

export function posterize(pixels: Pixels, levels: number): Pixels {
  const n = Math.round(clampNumber(levels, 2, 64, 4));
  const step = 255 / (n - 1);
  const table = new Uint8ClampedArray(256);
  for (let v = 0; v < 256; v++) table[v] = Math.round(v / step) * step;
  const out = blankLike(pixels);
  const src = pixels.data;
  const dst = out.data;
  const len = src.length;
  for (let i = 0; i < len; i += 4) {
    dst[i] = table[src[i] ?? 0] ?? 0;
    dst[i + 1] = table[src[i + 1] ?? 0] ?? 0;
    dst[i + 2] = table[src[i + 2] ?? 0] ?? 0;
    dst[i + 3] = src[i + 3] ?? 0;
  }
  return out;
}

export function solarize(pixels: Pixels, threshold: number): Pixels {
  const t = clampNumber(threshold, 0, 255, 128);
  const out = blankLike(pixels);
  const src = pixels.data;
  const dst = out.data;
  const len = src.length;
  for (let i = 0; i < len; i += 4) {
    const r = src[i] ?? 0;
    const g = src[i + 1] ?? 0;
    const b = src[i + 2] ?? 0;
    dst[i] = r > t ? 255 - r : r;
    dst[i + 1] = g > t ? 255 - g : g;
    dst[i + 2] = b > t ? 255 - b : b;
    dst[i + 3] = src[i + 3] ?? 0;
  }
  return out;
}

/** Brightness (0 to 255) of every pixel, as one plane. */
export function lumaPlane(pixels: Pixels): Uint8ClampedArray {
  const src = pixels.data;
  const len = pixels.width * pixels.height;
  const plane = new Uint8ClampedArray(len);
  const lr = LUMA[0];
  const lg = LUMA[1];
  const lb = LUMA[2];
  for (let p = 0, i = 0; p < len; p++, i += 4) {
    plane[p] = lr * (src[i] ?? 0) + lg * (src[i + 1] ?? 0) + lb * (src[i + 2] ?? 0);
  }
  return plane;
}

/**
 * Otsu's method: the cutoff t (1 to 255) that best separates `histogram` into "below t" and
 * "t and above", by maximising the variance between the two groups. The lowest such t on a tie.
 */
export function otsuThreshold(histogram: ArrayLike<number>): number {
  let total = 0;
  let sumAll = 0;
  for (let v = 0; v < 256; v++) {
    const count = histogram[v] ?? 0;
    total += count;
    sumAll += v * count;
  }
  if (total === 0) return 128;
  let below = 0;
  let sumBelow = 0;
  let best = -1;
  let bestT = 128;
  for (let t = 1; t < 256; t++) {
    const count = histogram[t - 1] ?? 0;
    below += count;
    sumBelow += (t - 1) * count;
    const above = total - below;
    if (below === 0 || above === 0) continue;
    const meanBelow = sumBelow / below;
    const meanAbove = (sumAll - sumBelow) / above;
    const between = below * above * (meanBelow - meanAbove) ** 2;
    if (between > best + 1e-9) {
      best = between;
      bestT = t;
    }
  }
  return bestT;
}

/** The 8 × 8 Bayer matrix (values 0 to 63), built by the usual doubling rule. */
export function bayerMatrix(size = 8): number[][] {
  let m = [[0]];
  while (m.length < size) {
    const n = m.length;
    const next: number[][] = Array.from({ length: n * 2 }, () => new Array<number>(n * 2).fill(0));
    for (let y = 0; y < n; y++) {
      for (let x = 0; x < n; x++) {
        const v = 4 * (m[y]?.[x] ?? 0);
        const top = next[y] ?? [];
        const bottom = next[y + n] ?? [];
        top[x] = v;
        top[x + n] = v + 2;
        bottom[x] = v + 3;
        bottom[x + n] = v + 1;
      }
    }
    m = next;
  }
  return m;
}

const BAYER = bayerMatrix(8);
const BAYER_OFFSETS = Float32Array.from({ length: 64 }, (_, i) => {
  const v = BAYER[i >> 3]?.[i & 7] ?? 0;
  return ((v + 0.5) / 64 - 0.5) * 255;
});

export type ThresholdResult = { pixels: Pixels; level: number };

export function threshold(
  pixels: Pixels,
  options: { cutoff: number; auto: boolean; dither: Dither },
  progress?: Progress,
): ThresholdResult {
  const { width: w, height: h } = pixels;
  const plane = lumaPlane(pixels);
  let level = Math.round(clampNumber(options.cutoff, 0, 255, 128));
  if (options.auto) {
    const histogram = new Float64Array(256);
    const src = pixels.data;
    for (let p = 0, i = 3; p < plane.length; p++, i += 4) {
      if ((src[i] ?? 0) > 0) {
        const v = plane[p] ?? 0;
        histogram[v] = (histogram[v] ?? 0) + 1;
      }
    }
    level = otsuThreshold(histogram);
  }
  const tick = rowTicker(h, progress);
  const ink = new Uint8ClampedArray(plane.length);
  if (options.dither === 'diffusion') {
    // Rolling 2-row Floyd-Steinberg buffer: O(w) memory instead of O(w * h).
    let curRow = new Float32Array(w);
    let nextRow = new Float32Array(w);
    for (let x = 0; x < w; x++) curRow[x] = plane[x] ?? 0;
    for (let y = 0; y < h; y++) {
      tick(y);
      const rowBase = y * w;
      const hasNext = y + 1 < h;
      if (hasNext) {
        const nextBase = rowBase + w;
        for (let x = 0; x < w; x++) nextRow[x] = plane[nextBase + x] ?? 0;
      }
      for (let x = 0; x < w; x++) {
        const old = curRow[x] ?? 0;
        const white = old >= level;
        ink[rowBase + x] = white ? 255 : 0;
        const error = old - (white ? 255 : 0);
        if (x + 1 < w) curRow[x + 1] = (curRow[x + 1] ?? 0) + error * (7 / 16);
        if (hasNext) {
          if (x > 0) nextRow[x - 1] = (nextRow[x - 1] ?? 0) + error * (3 / 16);
          nextRow[x] = (nextRow[x] ?? 0) + error * (5 / 16);
          if (x + 1 < w) nextRow[x + 1] = (nextRow[x + 1] ?? 0) + error * (1 / 16);
        }
      }
      const tmp = curRow;
      curRow = nextRow;
      nextRow = tmp;
    }
  } else if (options.dither === 'ordered') {
    for (let y = 0; y < h; y++) {
      tick(y);
      const rowBase = y * w;
      const bayerRow = (y & 7) << 3;
      for (let x = 0; x < w; x++) {
        const cut = level + (BAYER_OFFSETS[bayerRow | (x & 7)] ?? 0);
        ink[rowBase + x] = (plane[rowBase + x] ?? 0) >= cut ? 255 : 0;
      }
    }
  } else {
    for (let y = 0; y < h; y++) {
      tick(y);
      const rowBase = y * w;
      for (let x = 0; x < w; x++) {
        ink[rowBase + x] = (plane[rowBase + x] ?? 0) >= level ? 255 : 0;
      }
    }
  }
  const out = blankLike(pixels);
  const src = pixels.data;
  const dst = out.data;
  for (let p = 0, i = 0; p < ink.length; p++, i += 4) {
    const v = ink[p] ?? 0;
    dst[i] = v;
    dst[i + 1] = v;
    dst[i + 2] = v;
    dst[i + 3] = src[i + 3] ?? 0;
  }
  return { pixels: out, level };
}

export function sharpen(
  pixels: Pixels,
  options: { amount: number; radius: number; threshold: number },
  progress?: Progress,
): Pixels {
  const amount = clampNumber(options.amount, 0, 500, 100) / 100;
  const radius = clampNumber(options.radius, 0.5, 50, 1);
  const limit = clampNumber(options.threshold, 0, 255, 0);
  const { width: w, height: h } = pixels;
  const src = pixels.data;
  const out = blankLike(pixels);
  const dst = out.data;
  const count = w * h;
  if (count === 0) return out;

  let hasAlpha = false;
  for (let i = 3; i < src.length; i += 4) {
    if (src[i]! < 255) {
      hasAlpha = true;
      break;
    }
  }

  const plane = new Float32Array(count);
  const scratch = new Float32Array(count);

  if (!hasAlpha) {
    for (let c = 0; c < 3; c++) {
      progress?.(c / 3);
      for (let p = 0, i = c; p < count; p++, i += 4) plane[p] = src[i]!;
      const blurred = blurPlaneFloat(plane, w, h, radius, scratch);
      for (let p = 0, i = c; p < count; p++, i += 4) {
        const v = plane[p]!;
        const diff = v - blurred[p]!;
        dst[i] = Math.abs(diff) > limit ? Math.round(v + amount * diff) : v;
      }
    }
    for (let i = 3; i < src.length; i += 4) dst[i] = 255;
    return out;
  }

  // Premultiply RGB by normalized alpha before blurring, then divide by blurred alpha so
  // transparent pixels contribute zero colour weight and leave opaque edges halo-free.
  const alphaPlane = new Float32Array(count);
  for (let p = 0, i = 3; p < count; p++, i += 4) {
    const a = src[i]!;
    alphaPlane[p] = a * INV_255;
    dst[i] = a;
  }
  const blurredAlpha = blurPlaneFloat(alphaPlane, w, h, radius, scratch);

  for (let c = 0; c < 3; c++) {
    progress?.(c / 3);
    for (let p = 0, i = c; p < count; p++, i += 4) {
      plane[p] = src[i]! * alphaPlane[p]!;
    }
    const blurredPremul = blurPlaneFloat(plane, w, h, radius, scratch);
    for (let p = 0, i = c; p < count; p++, i += 4) {
      const v = src[i]!;
      if (alphaPlane[p]! === 0) {
        dst[i] = v;
        continue;
      }
      const ba = blurredAlpha[p]!;
      const blurredVal = ba > 1e-6 ? blurredPremul[p]! / ba : v;
      const diff = v - blurredVal;
      dst[i] = Math.abs(diff) > limit ? Math.round(v + amount * diff) : v;
    }
  }
  return out;
}

export function sketch(pixels: Pixels, options: { radius: number }, progress?: Progress): Pixels {
  const radius = clampNumber(options.radius, 0.5, 50, 8);
  const { width: w, height: h } = pixels;
  const gray = lumaPlane(pixels);
  progress?.(0.2);
  const count = gray.length;
  const negative = new Uint8ClampedArray(count);
  for (let p = 0; p < count; p++) negative[p] = 255 - (gray[p] ?? 0);
  const blurred = blurPlane(negative, w, h, radius);
  progress?.(0.8);
  const out = blankLike(pixels);
  const src = pixels.data;
  const dst = out.data;
  for (let p = 0, i = 0; p < count; p++, i += 4) {
    const b = blurred[p] ?? 0;
    const v = b >= 255 ? 255 : Math.min(255, ((gray[p] ?? 0) * 255) / (255 - b));
    dst[i] = v;
    dst[i + 1] = v;
    dst[i + 2] = v;
    dst[i + 3] = src[i + 3] ?? 0;
  }
  return out;
}

/** Most block colours the palette is chosen from; more are sampled evenly. */
export const PALETTE_SAMPLE = 65_536;

export function pixelate(
  pixels: Pixels,
  options: { block: number; colors: number },
  progress?: Progress,
): Pixels {
  const block = Math.round(clampNumber(options.block, 1, 1024, 8));
  const colors = Math.round(clampNumber(options.colors, 0, 256, 0));
  const { width: w, height: h } = pixels;
  const src = pixels.data;
  const cols = Math.ceil(w / block);
  const rows = Math.ceil(h / block);
  // Colour is averaged weighted by alpha, so transparent pixels do not darken a block's colour.
  const averages = new Float64Array(cols * rows * 4);
  const tick = rowTicker(rows, progress);
  if (block === 1) {
    for (let y = 0; y < h; y++) {
      tick(y);
      const rowStart = y * w * 4;
      const rowEnd = rowStart + w * 4;
      for (let i = rowStart; i < rowEnd; i += 4) {
        const a = src[i + 3] ?? 0;
        if (a > 0) {
          averages[i] = src[i] ?? 0;
          averages[i + 1] = src[i + 1] ?? 0;
          averages[i + 2] = src[i + 2] ?? 0;
          averages[i + 3] = a;
        }
      }
    }
  } else {
    for (let by = 0; by < rows; by++) {
      tick(by);
      const yStart = by * block;
      const yEnd = Math.min(h, yStart + block);
      const rowBlockBase = by * cols;
      for (let bx = 0; bx < cols; bx++) {
        let r = 0;
        let g = 0;
        let b = 0;
        let a = 0;
        let n = 0;
        const xStart = bx * block;
        const xEnd = Math.min(w, xStart + block);
        for (let y = yStart; y < yEnd; y++) {
          let i = (y * w + xStart) * 4;
          const rowStop = (y * w + xEnd) * 4;
          for (; i < rowStop; i += 4) {
            const alpha = src[i + 3] ?? 0;
            r += (src[i] ?? 0) * alpha;
            g += (src[i + 1] ?? 0) * alpha;
            b += (src[i + 2] ?? 0) * alpha;
            a += alpha;
            n++;
          }
        }
        const k = (rowBlockBase + bx) * 4;
        if (a > 0) {
          const invA = 1 / a;
          averages[k] = r * invA;
          averages[k + 1] = g * invA;
          averages[k + 2] = b * invA;
        }
        averages[k + 3] = n > 0 ? a / n : 0;
      }
    }
  }
  if (colors > 0) {
    const palette = medianCutRgba(averages, colors);
    if (palette.length > 0) {
      const { palR, palG, palB, findIndex } = createColorIndexLookup(palette);
      for (let k = 0; k < averages.length; k += 4) {
        const idx = findIndex(averages[k] ?? 0, averages[k + 1] ?? 0, averages[k + 2] ?? 0);
        averages[k] = palR[idx] ?? 0;
        averages[k + 1] = palG[idx] ?? 0;
        averages[k + 2] = palB[idx] ?? 0;
      }
    }
  }
  const out = blankLike(pixels);
  const dst = out.data;
  if (block === 1) {
    for (let i = 0; i < dst.length; i++) dst[i] = averages[i] ?? 0;
  } else {
    const rowStride = w * 4;
    for (let by = 0; by < rows; by++) {
      const yStart = by * block;
      const yEnd = Math.min(h, yStart + block);
      const firstRowStart = yStart * rowStride;
      const rowBlockBase = by * cols;
      for (let bx = 0; bx < cols; bx++) {
        const k = (rowBlockBase + bx) * 4;
        const r = averages[k] ?? 0;
        const g = averages[k + 1] ?? 0;
        const b = averages[k + 2] ?? 0;
        const a = averages[k + 3] ?? 0;
        const xStart = bx * block;
        const xEnd = Math.min(w, xStart + block);
        for (let x = xStart; x < xEnd; x++) {
          const i = firstRowStart + x * 4;
          dst[i] = r;
          dst[i + 1] = g;
          dst[i + 2] = b;
          dst[i + 3] = a;
        }
      }
      const firstRowEnd = firstRowStart + rowStride;
      for (let y = yStart + 1; y < yEnd; y++) {
        dst.copyWithin(y * rowStride, firstRowStart, firstRowEnd);
      }
    }
  }
  return out;
}

/** Applies one effect to a copy of `pixels`. The input is never changed. */
export function applyEffect(pixels: Pixels, effect: Effect, progress?: Progress): Pixels {
  switch (effect.kind) {
    case 'invert':
      return invert(pixels, effect.alpha);
    case 'hue':
      return hueShift(pixels, effect.degrees);
    case 'sepia':
      return sepia(pixels, effect.amount);
    case 'posterize':
      return posterize(pixels, effect.levels);
    case 'solarize':
      return solarize(pixels, effect.threshold);
    case 'threshold':
      return threshold(pixels, effect, progress).pixels;
    case 'sharpen':
      return sharpen(pixels, effect, progress);
    case 'sketch':
      return sketch(pixels, effect, progress);
    case 'pixelate':
      return pixelate(pixels, effect, progress);
  }
}
