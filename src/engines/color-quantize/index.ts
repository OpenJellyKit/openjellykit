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

type Box = { start: number; end: number; range: number; channel: number };

function describeBox(samples: Uint8Array, order: Uint32Array, start: number, end: number): Box {
  const min = [255, 255, 255];
  const max = [0, 0, 0];
  for (let i = start; i < end; i += 1) {
    const at = order[i]! * 3;
    for (let c = 0; c < 3; c += 1) {
      const v = samples[at + c]!;
      if (v < min[c]!) min[c] = v;
      if (v > max[c]!) max[c] = v;
    }
  }
  let channel = 0;
  for (let c = 1; c < 3; c += 1) {
    if (max[c]! - min[c]! > max[channel]! - min[channel]!) channel = c;
  }
  return { start, end, range: max[channel]! - min[channel]!, channel };
}

/** Splits a box at the median of its widest channel; both halves are never empty. */
function splitBox(samples: Uint8Array, order: Uint32Array, box: Box, scratch: Uint32Array) {
  const { start, end, channel } = box;
  const histogram = new Uint32Array(256);
  let top = 0;
  for (let i = start; i < end; i += 1) {
    const v = samples[order[i]! * 3 + channel]!;
    histogram[v]! += 1;
    if (v > top) top = v;
  }
  const half = (end - start) / 2;
  let cut = 0;
  for (let running = 0; cut < 256; cut += 1) {
    running += histogram[cut]!;
    if (running >= half) break;
  }
  // Values up to `cut` go left. If the median is the largest value, move the cut down to the
  // largest value below it, which exists because the box has a range.
  if (cut >= top) {
    cut = top - 1;
    while (cut > 0 && histogram[cut] === 0) cut -= 1;
  }
  let left = start;
  let right = end;
  for (let i = start; i < end; i += 1) {
    const index = order[i]!;
    if (samples[index * 3 + channel]! <= cut) scratch[left++] = index;
    else scratch[--right] = index;
  }
  order.set(scratch.subarray(start, end), start);
  return [describeBox(samples, order, start, left), describeBox(samples, order, left, end)];
}

function finish(sums: Float64Array, counts: Uint32Array, total: number): Swatch[] {
  const out: Swatch[] = [];
  for (let k = 0; k < counts.length; k += 1) {
    const count = counts[k]!;
    if (!count) continue;
    const r = Math.round(sums[k * 3]! / count);
    const g = Math.round(sums[k * 3 + 1]! / count);
    const b = Math.round(sums[k * 3 + 2]! / count);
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

function medianCutBoxes(samples: Uint8Array, count: number) {
  const n = samples.length / 3;
  const order = new Uint32Array(n);
  for (let i = 0; i < n; i += 1) order[i] = i;
  const scratch = new Uint32Array(n);
  const boxes = n ? [describeBox(samples, order, 0, n)] : [];
  while (boxes.length < count) {
    // Split where it helps most: many pixels spread over a wide range.
    let best = -1;
    let bestScore = 0;
    boxes.forEach((box, index) => {
      const score = box.range * (box.end - box.start);
      if (score > bestScore) {
        bestScore = score;
        best = index;
      }
    });
    if (best < 0) break;
    const [a, b] = splitBox(samples, order, boxes[best]!, scratch);
    boxes.splice(best, 1, a!, b!);
  }
  return { boxes, order };
}

/**
 * Median cut: repeatedly halves the group of pixels with the widest spread, along its widest
 * channel, until there are `count` groups; each color is its group's mean. Deterministic.
 */
export function medianCut(samples: Uint8Array, count: number): Swatch[] {
  checkCount(count);
  const n = samples.length / 3;
  const { boxes, order } = medianCutBoxes(samples, count);
  const sums = new Float64Array(boxes.length * 3);
  const counts = new Uint32Array(boxes.length);
  boxes.forEach((box, k) => {
    for (let i = box.start; i < box.end; i += 1) {
      const at = order[i]! * 3;
      sums[k * 3]! += samples[at]!;
      sums[k * 3 + 1]! += samples[at + 1]!;
      sums[k * 3 + 2]! += samples[at + 2]!;
    }
    counts[k] = box.end - box.start;
  });
  return finish(sums, counts, n);
}

/**
 * K-means in RGB, started from the median-cut colors (so it is deterministic and starts close),
 * then refined: each pixel joins its nearest color and each color moves to the mean of its
 * pixels, until nothing moves or `iterations` passes are done.
 */
export function kMeans(samples: Uint8Array, count: number, iterations = 16): Swatch[] {
  checkCount(count);
  const n = samples.length / 3;
  const start = medianCut(samples, count);
  const k = start.length;
  if (!k) return [];
  const centers = new Float64Array(k * 3);
  start.forEach((swatch, index) => {
    centers[index * 3] = swatch.r;
    centers[index * 3 + 1] = swatch.g;
    centers[index * 3 + 2] = swatch.b;
  });
  const assigned = new Int32Array(n).fill(-1);
  const sums = new Float64Array(k * 3);
  const counts = new Uint32Array(k);
  for (let pass = 0; pass < Math.max(1, iterations); pass += 1) {
    let moved = 0;
    sums.fill(0);
    counts.fill(0);
    for (let i = 0; i < n; i += 1) {
      const r = samples[i * 3]!;
      const g = samples[i * 3 + 1]!;
      const b = samples[i * 3 + 2]!;
      let best = 0;
      let bestDistance = Infinity;
      for (let c = 0; c < k; c += 1) {
        const dr = r - centers[c * 3]!;
        const dg = g - centers[c * 3 + 1]!;
        const db = b - centers[c * 3 + 2]!;
        const distance = dr * dr + dg * dg + db * db;
        if (distance < bestDistance) {
          bestDistance = distance;
          best = c;
        }
      }
      if (assigned[i] !== best) {
        assigned[i] = best;
        moved += 1;
      }
      sums[best * 3]! += r;
      sums[best * 3 + 1]! += g;
      sums[best * 3 + 2]! += b;
      counts[best]! += 1;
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
  return finish(sums, counts, n);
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
