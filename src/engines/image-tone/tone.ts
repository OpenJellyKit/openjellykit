import { ToolError } from '@/lib/errors';
import { s } from './strings';

/** Straight (not premultiplied) RGBA, four bytes a pixel, row by row: the layout of `ImageData`. */
export type Pixels = { data: Uint8ClampedArray<ArrayBuffer>; width: number; height: number };

/** A tone table: entry `v` is what an 8-bit value `v` becomes. Always 256 entries of 0 to 255. */
export type Lut = Uint8Array<ArrayBuffer>;

/** One table per colour channel. Alpha is never changed. */
export type ChannelLuts = { red: Lut; green: Lut; blue: Lut };

/** A number forced into a range; anything that is not a finite number becomes `fallback`. */
function clampTo(value: number, min: number, max: number, fallback: number): number {
  if (!Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, value));
}

const toByte = (value: number) => Math.min(255, Math.max(0, Math.round(value)));

export function identityLut(): Lut {
  const lut = new Uint8Array(256);
  for (let v = 0; v < 256; v++) lut[v] = v;
  return lut;
}

export function isIdentityLut(lut: ArrayLike<number>): boolean {
  for (let v = 0; v < 256; v++) if (lut[v] !== v) return false;
  return true;
}

export type Levels = {
  /** Input value that becomes the output black. 0 to 254. */
  inBlack: number;
  /** Input value that becomes the output white. Kept at least one above `inBlack`. */
  inWhite: number;
  /** Midtone gamma, 0.1 to 10. Above 1 lifts the midtones, below 1 darkens them; 1 is neutral. */
  gamma: number;
  /** Output for the input black point, 0 to 255. May exceed `outWhite`, which inverts. */
  outBlack: number;
  /** Output for the input white point, 0 to 255. */
  outWhite: number;
};

export const NEUTRAL_LEVELS: Levels = {
  inBlack: 0,
  inWhite: 255,
  gamma: 1,
  outBlack: 0,
  outWhite: 255,
};

/**
 * The table of a Levels adjustment, as image editors define it: values at or under the input
 * black point go to the output black, at or over the input white point to the output white, and
 * the range between is stretched with `t^(1/gamma)`. Settings out of range are clamped.
 */
export function levelsLut(levels: Levels): Lut {
  const inBlack = clampTo(levels.inBlack, 0, 254, 0);
  const inWhite = Math.max(inBlack + 1, clampTo(levels.inWhite, 0, 255, 255));
  const gamma = clampTo(levels.gamma, 0.1, 10, 1);
  const outBlack = clampTo(levels.outBlack, 0, 255, 0);
  const outWhite = clampTo(levels.outWhite, 0, 255, 255);
  const lut = new Uint8Array(256);
  for (let v = 0; v < 256; v++) {
    const t = Math.min(1, Math.max(0, (v - inBlack) / (inWhite - inBlack)));
    lut[v] = toByte(outBlack + Math.pow(t, 1 / gamma) * (outWhite - outBlack));
  }
  return lut;
}

export type CurvePoint = readonly [x: number, y: number];

/**
 * The table of a tone curve through `points` (0 to 255 on both axes), by monotone cubic
 * interpolation (Fritsch–Carlson): smooth, and never overshooting between two points, so a
 * rising curve never dips. Points are sorted; of two with the same input the later wins. Before
 * the first point and after the last the curve is flat. No points is the identity; one point is
 * a constant.
 */
export function curveLut(points: readonly CurvePoint[]): Lut {
  const byX = new Map<number, number>();
  for (const [x, y] of points) {
    if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
    byX.set(toByte(x), clampTo(y, 0, 255, 0));
  }
  if (byX.size === 0) return identityLut();
  const xs = [...byX.keys()].sort((a, b) => a - b);
  const ys = xs.map((x) => byX.get(x) ?? 0);
  const n = xs.length;
  const lut = new Uint8Array(256);
  if (n === 1) return lut.fill(toByte(ys[0] ?? 0));

  // Secant slopes, then tangents limited so each piece stays monotone.
  const delta: number[] = [];
  for (let k = 0; k < n - 1; k++) {
    delta.push(((ys[k + 1] ?? 0) - (ys[k] ?? 0)) / ((xs[k + 1] ?? 0) - (xs[k] ?? 0)));
  }
  const m: number[] = [delta[0] ?? 0];
  for (let k = 1; k < n - 1; k++) {
    const a = delta[k - 1] ?? 0;
    const b = delta[k] ?? 0;
    m.push(a * b <= 0 ? 0 : (a + b) / 2);
  }
  m.push(delta[n - 2] ?? 0);
  for (let k = 0; k < n - 1; k++) {
    const d = delta[k] ?? 0;
    if (d === 0) {
      m[k] = 0;
      m[k + 1] = 0;
      continue;
    }
    const alpha = (m[k] ?? 0) / d;
    const beta = (m[k + 1] ?? 0) / d;
    const length = alpha * alpha + beta * beta;
    if (length > 9) {
      const tau = 3 / Math.sqrt(length);
      m[k] = tau * alpha * d;
      m[k + 1] = tau * beta * d;
    }
  }

  let piece = 0;
  for (let v = 0; v < 256; v++) {
    const first = xs[0] ?? 0;
    const last = xs[n - 1] ?? 255;
    if (v <= first) {
      lut[v] = toByte(ys[0] ?? 0);
      continue;
    }
    if (v >= last) {
      lut[v] = toByte(ys[n - 1] ?? 0);
      continue;
    }
    while (piece < n - 2 && v > (xs[piece + 1] ?? 0)) piece++;
    const x0 = xs[piece] ?? 0;
    const h = (xs[piece + 1] ?? 0) - x0;
    const t = (v - x0) / h;
    const t2 = t * t;
    const t3 = t2 * t;
    const y =
      (2 * t3 - 3 * t2 + 1) * (ys[piece] ?? 0) +
      (t3 - 2 * t2 + t) * h * (m[piece] ?? 0) +
      (-2 * t3 + 3 * t2) * (ys[piece + 1] ?? 0) +
      (t3 - t2) * h * (m[piece + 1] ?? 0);
    lut[v] = toByte(y);
  }
  return lut;
}

/** Tables applied one after another, as one table: `composeLuts(a, b)[v]` is `b[a[v]]`. */
export function composeLuts(...luts: readonly Lut[]): Lut {
  const out = identityLut();
  for (const lut of luts) {
    checkLut(lut);
    for (let v = 0; v < 256; v++) out[v] = lut[out[v] ?? 0] ?? 0;
  }
  return out;
}

function checkLut(lut: ArrayLike<number>): void {
  if (lut.length !== 256) throw new ToolError(s.badLutLength(lut.length));
}

/** New pixels with each channel looked up in its table. Alpha is kept. */
export function applyLuts(pixels: Pixels, luts: ChannelLuts): Pixels {
  checkLut(luts.red);
  checkLut(luts.green);
  checkLut(luts.blue);
  const { red, green, blue } = luts;
  const src = pixels.data;
  const dst = new Uint8ClampedArray(src.length);
  for (let i = 0; i < src.length; i += 4) {
    dst[i] = red[src[i] ?? 0] ?? 0;
    dst[i + 1] = green[src[i + 1] ?? 0] ?? 0;
    dst[i + 2] = blue[src[i + 2] ?? 0] ?? 0;
    dst[i + 3] = src[i + 3] ?? 0;
  }
  return { data: dst, width: pixels.width, height: pixels.height };
}

/** Rec. 601 luma of encoded values, the brightness most editors' histograms show. */
export function luma601(r: number, g: number, b: number): number {
  return 0.299 * r + 0.587 * g + 0.114 * b;
}

export type Histogram = {
  red: Uint32Array<ArrayBuffer>;
  green: Uint32Array<ArrayBuffer>;
  blue: Uint32Array<ArrayBuffer>;
  /** Rec. 601 luma, rounded. */
  luma: Uint32Array<ArrayBuffer>;
  /** Pixels counted: those not fully transparent. */
  count: number;
};

/** 256-bin counts of each channel and of luma over the pixels that are not fully transparent. */
export function histogram(pixels: Pixels): Histogram {
  const red = new Uint32Array(256);
  const green = new Uint32Array(256);
  const blue = new Uint32Array(256);
  const luma = new Uint32Array(256);
  const data = pixels.data;
  let count = 0;
  for (let i = 0; i < data.length; i += 4) {
    if ((data[i + 3] ?? 0) === 0) continue;
    const r = data[i] ?? 0;
    const g = data[i + 1] ?? 0;
    const b = data[i + 2] ?? 0;
    red[r]!++;
    green[g]!++;
    blue[b]!++;
    luma[Math.round(luma601(r, g, b))]!++;
    count++;
  }
  return { red, green, blue, luma, count };
}

export type ChannelStats = {
  count: number;
  mean: number;
  median: number;
  standardDeviation: number;
  min: number;
  max: number;
  /** Share (0 to 1) of pixels at 0. */
  atBlack: number;
  /** Share (0 to 1) of pixels at 255. */
  atWhite: number;
};

/** The smallest value at or under which at least `fraction` (0 to 1) of the counted pixels lie. */
export function percentile(bins: ArrayLike<number>, fraction: number): number {
  let total = 0;
  for (let v = 0; v < 256; v++) total += bins[v] ?? 0;
  if (total === 0) return 0;
  const target = clampTo(fraction, 0, 1, 0.5) * total;
  let running = 0;
  for (let v = 0; v < 256; v++) {
    running += bins[v] ?? 0;
    if (running >= target && running > 0) return v;
  }
  return 255;
}

/** Summary figures for one channel's 256 bins. Throws when nothing was counted. */
export function channelStats(bins: ArrayLike<number>): ChannelStats {
  let count = 0;
  let sum = 0;
  let min = -1;
  let max = -1;
  for (let v = 0; v < 256; v++) {
    const n = bins[v] ?? 0;
    if (n === 0) continue;
    if (min < 0) min = v;
    max = v;
    count += n;
    sum += n * v;
  }
  if (count === 0) throw new ToolError(s.noVisiblePixels);
  const mean = sum / count;
  let squares = 0;
  for (let v = 0; v < 256; v++) squares += (bins[v] ?? 0) * (v - mean) * (v - mean);
  return {
    count,
    mean,
    median: percentile(bins, 0.5),
    standardDeviation: Math.sqrt(squares / count),
    min,
    max,
    atBlack: (bins[0] ?? 0) / count,
    atWhite: (bins[255] ?? 0) / count,
  };
}
