/**
 * Color-quantize engine: reduces the pixels of a picture to a few representative colors and how
 * much of the picture each one covers. Pure and framework-free: it works on RGBA bytes as
 * `ImageData.data` holds them, so it runs in a worker, a test or the page alike. See README.md.
 */

import { ToolError } from '@/lib/errors';
import { s } from './strings';

export type Method = 'kmeans' | 'median-cut';

export type Swatch = {
  r: number;
  g: number;
  b: number;
  /** Lower-case `#rrggbb`. */
  hex: string;
  /** Sampled pixels this color stands for. */
  count: number;
  /** `count` as a fraction (0 to 1) of all sampled opaque pixels. */
  share: number;
};

export type Quantized = {
  /** Most common first; ties in hex order, so the result is stable. */
  colors: Swatch[];
  /** Opaque pixels that were looked at. */
  sampled: number;
  /** Pixels in the input, transparent ones included. */
  pixels: number;
};

export type SampleOptions = {
  /** Pixels with less alpha than this (0 to 255) are skipped. Default 128. */
  alphaThreshold?: number;
  /** At most this many pixels are kept, spread evenly over the picture. Default 100,000. */
  maxSamples?: number;
};

export type QuantizeOptions = SampleOptions & {
  /** How many colors to find, `MIN_COLORS` to `MAX_COLORS`. Fewer come back if the picture has fewer. */
  count: number;
  /** Default `kmeans`, which starts from the median-cut result and refines it. */
  method?: Method;
  /** Most refinement passes for k-means. Default 16. */
  iterations?: number;
};

export const MIN_COLORS = 1;
export const MAX_COLORS = 32;
export const DEFAULT_MAX_SAMPLES = 100_000;

const HEX = '0123456789abcdef';

/** `#rrggbb` for channels 0 to 255 (rounded and clamped). */
export function toHex(r: number, g: number, b: number): string {
  let out = '#';
  for (const value of [r, g, b]) {
    const v = Math.min(255, Math.max(0, Math.round(value)));
    out += HEX[v >> 4]! + HEX[v & 15]!;
  }
  return out;
}

/**
 * The opaque pixels to analyse, as packed RGB triples. When there are more than `maxSamples`
 * pixels, every n-th pixel is taken, so the sample is spread over the whole picture and the same
 * input always gives the same sample.
 */
export function samplePixels(rgba: Uint8ClampedArray | Uint8Array, options: SampleOptions = {}) {
  const alphaThreshold = options.alphaThreshold ?? 128;
  const maxSamples = Math.max(1, Math.floor(options.maxSamples ?? DEFAULT_MAX_SAMPLES));
  const pixels = Math.floor(rgba.length / 4);
  const step = Math.max(1, Math.ceil(pixels / maxSamples));
  const out = new Uint8Array(Math.min(pixels, maxSamples) * 3);
  let used = 0;
  for (let pixel = 0; pixel < pixels; pixel += step) {
    const at = pixel * 4;
    if (rgba[at + 3]! < alphaThreshold) continue;
    out[used] = rgba[at]!;
    out[used + 1] = rgba[at + 1]!;
    out[used + 2] = rgba[at + 2]!;
    used += 3;
  }
  return out.subarray(0, used);
}

const HIST_BITS = 5;
const HIST_SHIFT = 8 - HIST_BITS;
const HIST_SIZE = 1 << (HIST_BITS * 3); // 32,768 bins

const SRGB_TO_LINEAR = new Float64Array(256);
for (let i = 0; i < 256; i += 1) {
  const x = i / 255;
  SRGB_TO_LINEAR[i] = x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
}

function srgbChannelToLinear(c: number): number {
  const x = c / 255;
  return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
}

function linearChannelToSrgb(v: number): number {
  const clamped = v <= 0 ? 0 : v >= 1 ? 1 : v;
  const srgb = clamped <= 0.0031308 ? 12.92 * clamped : 1.055 * clamped ** (1 / 2.4) - 0.055;
  return Math.min(255, Math.max(0, Math.round(srgb * 255)));
}

/** Converts sRGB channels (0..255, possibly fractional bin averages) to OKLab [L, a, b]. */
function rgbToOklab(r: number, g: number, b: number, out: Float64Array, offset: number): void {
  const lr = Number.isInteger(r) ? SRGB_TO_LINEAR[r]! : srgbChannelToLinear(r);
  const lg = Number.isInteger(g) ? SRGB_TO_LINEAR[g]! : srgbChannelToLinear(g);
  const lb = Number.isInteger(b) ? SRGB_TO_LINEAR[b]! : srgbChannelToLinear(b);
  const l = Math.cbrt(0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb);
  const m = Math.cbrt(0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb);
  const s_ = Math.cbrt(0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb);
  out[offset] = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s_;
  out[offset + 1] = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s_;
  out[offset + 2] = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s_;
}

/** Converts an OKLab centroid [L, a, b] back to clamped, rounded sRGB [0..255]. */
function oklabToSrgb(L: number, a: number, b: number): [number, number, number] {
  const l_ = L + 0.3963377774 * a + 0.2158037573 * b;
  const m_ = L - 0.1055613458 * a - 0.0638541728 * b;
  const s_ = L - 0.0894841775 * a - 1.291485548 * b;
  const l = l_ * l_ * l_;
  const m = m_ * m_ * m_;
  const s__ = s_ * s_ * s_;
  const lr = 4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s__;
  const lg = -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s__;
  const lb = -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s__;
  return [linearChannelToSrgb(lr), linearChannelToSrgb(lg), linearChannelToSrgb(lb)];
}

type WeightedBins = {
  /** Number of populated bins. */
  count: number;
  /** Packed OKLab coordinates (L, a, b) per bin, length `count * 3`. */
  lab: Float64Array;
  /** Pixel count represented by each bin, length `count`. */
  weights: Uint32Array;
  /** Total pixels across all bins. */
  total: number;
};

/**
 * Aggregates packed RGB samples into a weighted 5-bit RGB histogram (up to 32,768 bins), keeping
 * the exact average RGB of each populated bin and converting it once to OKLab.
 */
function buildWeightedBins(samples: Uint8Array): WeightedBins {
  const total = Math.floor(samples.length / 3);
  if (!total) {
    return { count: 0, lab: new Float64Array(0), weights: new Uint32Array(0), total: 0 };
  }
  const slotOf = new Int32Array(HIST_SIZE).fill(-1);
  const maxBins = Math.min(total, HIST_SIZE);
  const sumR = new Float64Array(maxBins);
  const sumG = new Float64Array(maxBins);
  const sumB = new Float64Array(maxBins);
  const weights = new Uint32Array(maxBins);
  let binCount = 0;

  for (let i = 0; i < total; i += 1) {
    const at = i * 3;
    const r = samples[at]!;
    const g = samples[at + 1]!;
    const b = samples[at + 2]!;
    const key =
      ((r >> HIST_SHIFT) << (HIST_BITS * 2)) | ((g >> HIST_SHIFT) << HIST_BITS) | (b >> HIST_SHIFT);
    let slot = slotOf[key]!;
    if (slot === -1) {
      slot = binCount;
      slotOf[key] = slot;
      binCount += 1;
    }
    sumR[slot]! += r;
    sumG[slot]! += g;
    sumB[slot]! += b;
    weights[slot]! += 1;
  }

  const lab = new Float64Array(binCount * 3);
  for (let i = 0; i < binCount; i += 1) {
    const w = weights[i]!;
    rgbToOklab(sumR[i]! / w, sumG[i]! / w, sumB[i]! / w, lab, i * 3);
  }
  return { count: binCount, lab, weights: weights.subarray(0, binCount), total };
}

type Box = { start: number; end: number; weight: number; range: number; channel: number };

function describeBox(
  lab: Float64Array,
  weights: Uint32Array,
  order: Uint32Array,
  start: number,
  end: number,
): Box {
  let min0 = Infinity;
  let min1 = Infinity;
  let min2 = Infinity;
  let max0 = -Infinity;
  let max1 = -Infinity;
  let max2 = -Infinity;
  let weight = 0;
  for (let i = start; i < end; i += 1) {
    const idx = order[i]!;
    weight += weights[idx]!;
    const at = idx * 3;
    const v0 = lab[at]!;
    const v1 = lab[at + 1]!;
    const v2 = lab[at + 2]!;
    if (v0 < min0) min0 = v0;
    if (v0 > max0) max0 = v0;
    if (v1 < min1) min1 = v1;
    if (v1 > max1) max1 = v1;
    if (v2 < min2) min2 = v2;
    if (v2 > max2) max2 = v2;
  }
  const r0 = max0 - min0;
  const r1 = max1 - min1;
  const r2 = max2 - min2;
  let channel = 0;
  let range = r0;
  if (r1 > range) {
    channel = 1;
    range = r1;
  }
  if (r2 > range) {
    channel = 2;
    range = r2;
  }
  return { start, end, weight, range, channel };
}

/** Splits a box at the weighted median of its widest OKLab axis; both halves are never empty. */
function splitBox(
  lab: Float64Array,
  weights: Uint32Array,
  order: Uint32Array,
  box: Box,
): [Box, Box] {
  const { start, end, channel } = box;
  order.subarray(start, end).sort((a, b) => lab[a * 3 + channel]! - lab[b * 3 + channel]! || a - b);

  const half = box.weight / 2;
  let running = 0;
  let mid = start;
  while (mid < end - 1) {
    running += weights[order[mid]!]!;
    mid += 1;
    if (running >= half) break;
  }

  const cutVal = lab[order[mid - 1]! * 3 + channel]!;
  const topVal = lab[order[end - 1]! * 3 + channel]!;
  if (cutVal >= topVal) {
    // Move the split below the maximum value so both halves remain non-empty.
    while (mid > start + 1 && lab[order[mid - 1]! * 3 + channel]! >= topVal) {
      mid -= 1;
    }
  } else {
    // Keep bins sharing the exact cut value on the left side.
    while (mid < end - 1 && lab[order[mid]! * 3 + channel]! <= cutVal) {
      mid += 1;
    }
  }

  return [describeBox(lab, weights, order, start, mid), describeBox(lab, weights, order, mid, end)];
}

function finishOklab(sums: Float64Array, counts: Uint32Array, total: number): Swatch[] {
  const out: Swatch[] = [];
  for (let k = 0; k < counts.length; k += 1) {
    const count = counts[k]!;
    if (!count) continue;
    const [r, g, b] = oklabToSrgb(
      sums[k * 3]! / count,
      sums[k * 3 + 1]! / count,
      sums[k * 3 + 2]! / count,
    );
    out.push({ r, g, b, hex: toHex(r, g, b), count, share: count / total });
  }
  return mergeSame(out, total).sort(
    (a, b) => b.count - a.count || (a.hex < b.hex ? -1 : a.hex > b.hex ? 1 : 0),
  );
}

/** Two clusters can round to the same color; report it once. */
function mergeSame(swatches: Swatch[], total: number): Swatch[] {
  const byHex = new Map<string, Swatch>();
  for (const swatch of swatches) {
    const seen = byHex.get(swatch.hex);
    if (seen) {
      seen.count += swatch.count;
      seen.share = seen.count / total;
    } else byHex.set(swatch.hex, { ...swatch });
  }
  return [...byHex.values()];
}

function checkCount(count: number): number {
  if (!Number.isInteger(count) || count < MIN_COLORS || count > MAX_COLORS) {
    throw new ToolError(s.badCount(MIN_COLORS, MAX_COLORS));
  }
  return count;
}

function medianCutBins(bins: WeightedBins, count: number) {
  const { count: m, lab, weights } = bins;
  const order = new Uint32Array(m);
  for (let i = 0; i < m; i += 1) order[i] = i;
  const boxes = m ? [describeBox(lab, weights, order, 0, m)] : [];
  while (boxes.length < count) {
    // Split where it helps most: high pixel weight spread over a wide perceptual range.
    let best = -1;
    let bestScore = 0;
    for (let index = 0; index < boxes.length; index += 1) {
      const box = boxes[index]!;
      if (box.end - box.start <= 1) continue;
      const score = box.range * box.weight;
      if (score > bestScore) {
        bestScore = score;
        best = index;
      }
    }
    if (best < 0) break;
    const [a, b] = splitBox(lab, weights, order, boxes[best]!);
    boxes.splice(best, 1, a, b);
  }
  const sums = new Float64Array(boxes.length * 3);
  const counts = new Uint32Array(boxes.length);
  for (let k = 0; k < boxes.length; k += 1) {
    const box = boxes[k]!;
    let s0 = 0;
    let s1 = 0;
    let s2 = 0;
    for (let i = box.start; i < box.end; i += 1) {
      const idx = order[i]!;
      const w = weights[idx]!;
      const at = idx * 3;
      s0 += lab[at]! * w;
      s1 += lab[at + 1]! * w;
      s2 += lab[at + 2]! * w;
    }
    sums[k * 3] = s0;
    sums[k * 3 + 1] = s1;
    sums[k * 3 + 2] = s2;
    counts[k] = box.weight;
  }
  return { sums, counts };
}

/**
 * Median cut in OKLab: aggregates samples into weighted 5-bit RGB bins, repeatedly halves the
 * group with the widest perceptual spread along its widest axis, until there are `count` groups;
 * each color is its group's weighted OKLab centroid converted back to sRGB. Deterministic.
 */
export function medianCut(samples: Uint8Array, count: number): Swatch[] {
  checkCount(count);
  const bins = buildWeightedBins(samples);
  if (!bins.count) return [];
  const { sums, counts } = medianCutBins(bins, count);
  return finishOklab(sums, counts, bins.total);
}

/**
 * Weighted k-means in OKLab, started from the median-cut centroids (so it is deterministic and
 * starts close), then refined over the weighted histogram bins until nothing moves or `iterations`
 * passes are done.
 */
export function kMeans(samples: Uint8Array, count: number, iterations = 16): Swatch[] {
  checkCount(count);
  const bins = buildWeightedBins(samples);
  if (!bins.count) return [];
  const initial = medianCutBins(bins, count);
  const k = initial.counts.length;
  if (!k) return [];

  const centers = new Float64Array(k * 3);
  for (let c = 0; c < k; c += 1) {
    const size = initial.counts[c]!;
    centers[c * 3] = initial.sums[c * 3]! / size;
    centers[c * 3 + 1] = initial.sums[c * 3 + 1]! / size;
    centers[c * 3 + 2] = initial.sums[c * 3 + 2]! / size;
  }

  const { count: m, lab, weights } = bins;
  const assigned = new Int32Array(m).fill(-1);
  const sums = new Float64Array(k * 3);
  const counts = new Uint32Array(k);
  const maxPasses = Math.max(1, iterations);

  for (let pass = 0; pass < maxPasses; pass += 1) {
    let moved = 0;
    sums.fill(0);
    counts.fill(0);
    for (let i = 0; i < m; i += 1) {
      const at = i * 3;
      const l = lab[at]!;
      const a = lab[at + 1]!;
      const b = lab[at + 2]!;
      let best = 0;
      let bestDistance = Infinity;
      for (let c = 0; c < k; c += 1) {
        const dl = l - centers[c * 3]!;
        const da = a - centers[c * 3 + 1]!;
        const db = b - centers[c * 3 + 2]!;
        const distance = dl * dl + da * da + db * db;
        if (distance < bestDistance) {
          bestDistance = distance;
          best = c;
        }
      }
      if (assigned[i] !== best) {
        assigned[i] = best;
        moved += 1;
      }
      const w = weights[i]!;
      sums[best * 3]! += l * w;
      sums[best * 3 + 1]! += a * w;
      sums[best * 3 + 2]! += b * w;
      counts[best]! += w;
    }
    for (let c = 0; c < k; c += 1) {
      const size = counts[c]!;
      if (!size) continue;
      centers[c * 3] = sums[c * 3]! / size;
      centers[c * 3 + 1] = sums[c * 3 + 1]! / size;
      centers[c * 3 + 2] = sums[c * 3 + 2]! / size;
    }
    if (!moved) break;
  }
  return finishOklab(sums, counts, bins.total);
}

/** Samples the opaque pixels of RGBA bytes and finds their `count` main colors. */
export function quantizePixels(
  rgba: Uint8ClampedArray | Uint8Array,
  options: QuantizeOptions,
): Quantized {
  checkCount(options.count);
  const samples = samplePixels(rgba, options);
  const sampled = samples.length / 3;
  if (!sampled) throw new ToolError(s.noOpaquePixels);
  const colors =
    options.method === 'median-cut'
      ? medianCut(samples, options.count)
      : kMeans(samples, options.count, options.iterations);
  return { colors, sampled, pixels: Math.floor(rgba.length / 4) };
}
