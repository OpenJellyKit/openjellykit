import { blurPlane } from './blur';
import { blankLike, clampNumber, luma, rowTicker, type Pixels, type Progress } from './pixels';
import { medianCut, nearestColor } from './quantize';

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

export function invert(pixels: Pixels, alpha = false): Pixels {
  const out = blankLike(pixels);
  const src = pixels.data;
  const dst = out.data;
  for (let i = 0; i < src.length; i += 4) {
    dst[i] = 255 - (src[i] ?? 0);
    dst[i + 1] = 255 - (src[i + 1] ?? 0);
    dst[i + 2] = 255 - (src[i + 2] ?? 0);
    dst[i + 3] = alpha ? 255 - (src[i + 3] ?? 0) : (src[i + 3] ?? 0);
  }
  return out;
}

function hueToChannel(p: number, q: number, t: number): number {
  let h = t;
  if (h < 0) h += 1;
  if (h > 1) h -= 1;
  if (h < 1 / 6) return p + (q - p) * 6 * h;
  if (h < 1 / 2) return q;
  if (h < 2 / 3) return p + (q - p) * (2 / 3 - h) * 6;
  return p;
}

/** One RGB colour (0 to 255) with its HSL hue turned by `degrees`. */
export function rotateHue(
  r: number,
  g: number,
  b: number,
  degrees: number,
): [number, number, number] {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  if (max === min) return [r, g, b];
  const l = (max + min) / 2;
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h =
    max === rn
      ? (gn - bn) / d + (gn < bn ? 6 : 0)
      : max === gn
        ? (bn - rn) / d + 2
        : (rn - gn) / d + 4;
  h = (((h / 6 + degrees / 360) % 1) + 1) % 1;
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  return [
    hueToChannel(p, q, h + 1 / 3) * 255,
    hueToChannel(p, q, h) * 255,
    hueToChannel(p, q, h - 1 / 3) * 255,
  ];
}

export function hueShift(pixels: Pixels, degrees: number): Pixels {
  const turn = clampNumber(degrees, -360, 360, 0);
  const out = blankLike(pixels);
  const src = pixels.data;
  const dst = out.data;
  for (let i = 0; i < src.length; i += 4) {
    const [r, g, b] = rotateHue(src[i] ?? 0, src[i + 1] ?? 0, src[i + 2] ?? 0, turn);
    dst[i] = r;
    dst[i + 1] = g;
    dst[i + 2] = b;
    dst[i + 3] = src[i + 3] ?? 0;
  }
  return out;
}

/** The sepia matrix of the Filter Effects specification, rows for R, G and B. */
const SEPIA = [
  [0.393, 0.769, 0.189],
  [0.349, 0.686, 0.168],
  [0.272, 0.534, 0.131],
] as const;

export function sepia(pixels: Pixels, amount: number): Pixels {
  const a = clampNumber(amount, 0, 100, 100) / 100;
  const m = SEPIA.map((row, i) => row.map((v, j) => (i === j ? 1 - a : 0) + v * a));
  const [m0 = [], m1 = [], m2 = []] = m;
  const out = blankLike(pixels);
  const src = pixels.data;
  const dst = out.data;
  for (let i = 0; i < src.length; i += 4) {
    const r = src[i] ?? 0;
    const g = src[i + 1] ?? 0;
    const b = src[i + 2] ?? 0;
    dst[i] = (m0[0] ?? 0) * r + (m0[1] ?? 0) * g + (m0[2] ?? 0) * b;
    dst[i + 1] = (m1[0] ?? 0) * r + (m1[1] ?? 0) * g + (m1[2] ?? 0) * b;
    dst[i + 2] = (m2[0] ?? 0) * r + (m2[1] ?? 0) * g + (m2[2] ?? 0) * b;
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
  for (let i = 0; i < src.length; i += 4) {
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
  for (let i = 0; i < src.length; i += 4) {
    for (let c = 0; c < 3; c++) {
      const v = src[i + c] ?? 0;
      dst[i + c] = v > t ? 255 - v : v;
    }
    dst[i + 3] = src[i + 3] ?? 0;
  }
  return out;
}

/** Brightness (0 to 255) of every pixel, as one plane. */
export function lumaPlane(pixels: Pixels): Uint8ClampedArray {
  const src = pixels.data;
  const plane = new Uint8ClampedArray(pixels.width * pixels.height);
  for (let p = 0, i = 0; p < plane.length; p++, i += 4) {
    plane[p] = luma(src[i] ?? 0, src[i + 1] ?? 0, src[i + 2] ?? 0);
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
    for (let p = 0; p < plane.length; p++) {
      if ((src[p * 4 + 3] ?? 0) > 0) histogram[plane[p] ?? 0] = (histogram[plane[p] ?? 0] ?? 0) + 1;
    }
    level = otsuThreshold(histogram);
  }
  const tick = rowTicker(h, progress);
  const ink = new Uint8ClampedArray(plane.length);
  if (options.dither === 'diffusion') {
    const buffer = Float32Array.from(plane);
    for (let y = 0; y < h; y++) {
      tick(y);
      for (let x = 0; x < w; x++) {
        const p = y * w + x;
        const old = buffer[p] ?? 0;
        const white = old >= level;
        ink[p] = white ? 255 : 0;
        const error = old - (white ? 255 : 0);
        if (x + 1 < w) buffer[p + 1] = (buffer[p + 1] ?? 0) + (error * 7) / 16;
        if (y + 1 < h) {
          if (x > 0) buffer[p + w - 1] = (buffer[p + w - 1] ?? 0) + (error * 3) / 16;
          buffer[p + w] = (buffer[p + w] ?? 0) + (error * 5) / 16;
          if (x + 1 < w) buffer[p + w + 1] = (buffer[p + w + 1] ?? 0) + error / 16;
        }
      }
    }
  } else {
    for (let y = 0; y < h; y++) {
      tick(y);
      const row = BAYER[y % 8] ?? [];
      for (let x = 0; x < w; x++) {
        const p = y * w + x;
        const cut =
          options.dither === 'ordered'
            ? level + (((row[x % 8] ?? 0) + 0.5) / 64 - 0.5) * 255
            : level;
        ink[p] = (plane[p] ?? 0) >= cut ? 255 : 0;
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
  const plane = new Uint8ClampedArray(w * h);
  for (let c = 0; c < 3; c++) {
    progress?.(c / 3);
    for (let p = 0; p < plane.length; p++) plane[p] = src[p * 4 + c] ?? 0;
    const blurred = blurPlane(plane, w, h, radius);
    for (let p = 0; p < plane.length; p++) {
      const v = plane[p] ?? 0;
      const diff = v - (blurred[p] ?? 0);
      dst[p * 4 + c] = Math.abs(diff) > limit ? v + amount * diff : v;
    }
  }
  for (let i = 3; i < src.length; i += 4) dst[i] = src[i] ?? 0;
  return out;
}

export function sketch(pixels: Pixels, options: { radius: number }, progress?: Progress): Pixels {
  const radius = clampNumber(options.radius, 0.5, 50, 8);
  const { width: w, height: h } = pixels;
  const gray = lumaPlane(pixels);
  progress?.(0.2);
  const negative = new Uint8ClampedArray(gray.length);
  for (let p = 0; p < gray.length; p++) negative[p] = 255 - (gray[p] ?? 0);
  const blurred = blurPlane(negative, w, h, radius);
  progress?.(0.8);
  const out = blankLike(pixels);
  const src = pixels.data;
  const dst = out.data;
  for (let p = 0, i = 0; p < gray.length; p++, i += 4) {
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
  for (let by = 0; by < rows; by++) {
    tick(by);
    for (let bx = 0; bx < cols; bx++) {
      let r = 0;
      let g = 0;
      let b = 0;
      let a = 0;
      let n = 0;
      const yEnd = Math.min(h, (by + 1) * block);
      const xEnd = Math.min(w, (bx + 1) * block);
      for (let y = by * block; y < yEnd; y++) {
        for (let x = bx * block; x < xEnd; x++) {
          const i = (y * w + x) * 4;
          const alpha = src[i + 3] ?? 0;
          r += (src[i] ?? 0) * alpha;
          g += (src[i + 1] ?? 0) * alpha;
          b += (src[i + 2] ?? 0) * alpha;
          a += alpha;
          n++;
        }
      }
      const k = (by * cols + bx) * 4;
      averages[k] = a > 0 ? r / a : 0;
      averages[k + 1] = a > 0 ? g / a : 0;
      averages[k + 2] = a > 0 ? b / a : 0;
      averages[k + 3] = n > 0 ? a / n : 0;
    }
  }
  if (colors > 0) {
    let visibleCount = 0;
    for (let k = 3; k < averages.length; k += 4) if ((averages[k] ?? 0) > 0) visibleCount++;
    // Median cut grows faster than linearly; an even sample of the blocks finds the same palette.
    const stride = Math.max(1, Math.ceil(visibleCount / PALETTE_SAMPLE));
    const visible: [number, number, number][] = [];
    for (let k = 0, seen = 0; k < averages.length; k += 4) {
      if ((averages[k + 3] ?? 0) > 0 && seen++ % stride === 0) {
        visible.push([averages[k] ?? 0, averages[k + 1] ?? 0, averages[k + 2] ?? 0]);
      }
    }
    const palette = medianCut(visible, colors);
    for (let k = 0; k < averages.length; k += 4) {
      const [r, g, b] = nearestColor(
        palette,
        averages[k] ?? 0,
        averages[k + 1] ?? 0,
        averages[k + 2] ?? 0,
      );
      averages[k] = r;
      averages[k + 1] = g;
      averages[k + 2] = b;
    }
  }
  const out = blankLike(pixels);
  const dst = out.data;
  for (let y = 0; y < h; y++) {
    const rowBase = Math.floor(y / block) * cols;
    for (let x = 0; x < w; x++) {
      const k = (rowBase + Math.floor(x / block)) * 4;
      const i = (y * w + x) * 4;
      dst[i] = averages[k] ?? 0;
      dst[i + 1] = averages[k + 1] ?? 0;
      dst[i + 2] = averages[k + 2] ?? 0;
      dst[i + 3] = averages[k + 3] ?? 0;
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
