import type { Pixels, Progress } from '@/engines/pixel-effects';
import { code } from '@/lib/strings';
import type { Options } from './options';

/** Added to the file name: "beach.jpg" becomes "beach-denoised.jpg". */
export const SUFFIX = code`denoised`;

export const MIN_RADIUS = 1;
export const MAX_RADIUS = 5;

const clampInt = (v: number, min: number, max: number) =>
  Number.isFinite(v) ? Math.min(max, Math.max(min, Math.round(v))) : min;

function ticker(height: number, progress?: Progress) {
  const every = Math.max(1, Math.floor(height / 50));
  return (y: number) => {
    if (progress && y % every === 0) progress(y / height);
  };
}

/**
 * Median of each colour channel over a (2r + 1)² square, edges repeated outward. Runs in time
 * proportional to the radius, not its square: a 256-bin histogram per channel slides along each
 * row, and the median is walked up or down from where it was (Huang's method). Alpha is kept.
 */
export function medianFilter(pixels: Pixels, radiusValue: number, progress?: Progress): Pixels {
  const { width, height, data } = pixels;
  const out = new Uint8ClampedArray(data.length);
  if (width === 0 || height === 0) return { width, height, data: out };
  const r = clampInt(radiusValue, MIN_RADIUS, MAX_RADIUS);
  const size = 2 * r + 1;
  const k = (size * size - 1) >> 1;
  const hist = [new Int32Array(256), new Int32Array(256), new Int32Array(256)] as const;
  const med = [0, 0, 0];
  const lt = [0, 0, 0];
  const tick = ticker(height, progress);
  const cx = (x: number) => (x < 0 ? 0 : x >= width ? width - 1 : x);
  const cy = (y: number) => (y < 0 ? 0 : y >= height ? height - 1 : y);

  const column = (x: number, y: number, delta: 1 | -1) => {
    const col = cx(x);
    for (let dy = -r; dy <= r; dy++) {
      const i = (cy(y + dy) * width + col) * 4;
      for (let c = 0; c < 3; c++) {
        const v = data[i + c] ?? 0;
        const h = hist[c as 0 | 1 | 2];
        h[v] = (h[v] ?? 0) + delta;
        if (v < (med[c] ?? 0)) lt[c] = (lt[c] ?? 0) + delta;
      }
    }
  };

  for (let y = 0; y < height; y++) {
    for (let c = 0; c < 3; c++) {
      hist[c as 0 | 1 | 2].fill(0);
      med[c] = 0;
      lt[c] = 0;
    }
    for (let dx = -r; dx <= r; dx++) column(dx, y, 1);
    for (let x = 0; x < width; x++) {
      if (x > 0) {
        column(x - r - 1, y, -1);
        column(x + r, y, 1);
      }
      const i = (y * width + x) * 4;
      for (let c = 0; c < 3; c++) {
        const h = hist[c as 0 | 1 | 2];
        let m = med[c] ?? 0;
        let below = lt[c] ?? 0;
        // Fewer than k + 1 values may sit below the median, and at least k + 1 at or below it.
        while (below > k) {
          m--;
          below -= h[m] ?? 0;
        }
        while (below + (h[m] ?? 0) <= k) {
          below += h[m] ?? 0;
          m++;
        }
        med[c] = m;
        lt[c] = below;
        out[i + c] = m;
      }
      out[i + 3] = data[i + 3] ?? 0;
    }
    tick(y);
  }
  return { width, height, data: out };
}

/**
 * Bilateral filter: each pixel becomes a weighted mean of its (2r + 1)² neighbours, weighted both by
 * distance (Gaussian, σ = r / 2, at least 0.5 px) and by how close their colour is (Gaussian on the
 * mean squared channel difference, σ = `sigmaRange` levels). Flat areas are smoothed, edges kept.
 */
export function bilateralFilter(
  pixels: Pixels,
  radiusValue: number,
  sigmaRange: number,
  progress?: Progress,
): Pixels {
  const { width, height, data } = pixels;
  const out = new Uint8ClampedArray(data.length);
  if (width === 0 || height === 0) return { width, height, data: out };
  const r = clampInt(radiusValue, MIN_RADIUS, MAX_RADIUS);
  const sigmaS = Math.max(0.5, r / 2);
  const sr = Math.max(0.5, Number.isFinite(sigmaRange) ? sigmaRange : 25);
  const size = 2 * r + 1;
  const spatial = new Float32Array(size * size);
  for (let dy = -r; dy <= r; dy++)
    for (let dx = -r; dx <= r; dx++)
      spatial[(dy + r) * size + dx + r] = Math.exp(-(dx * dx + dy * dy) / (2 * sigmaS * sigmaS));
  // Indexed by the summed squared difference of the three channels. Past maxD the weight is under
  // 1.7e-5 (< 0.2 LSB worst-case tail), keeping the LUT compact while letting edges skip distant taps.
  const denom = 6 * sr * sr;
  const maxD = Math.min(3 * 255 * 255, Math.ceil(denom * 11));
  const range = new Float32Array(maxD + 1);
  for (let d = 0; d <= maxD; d++) range[d] = Math.exp(-d / denom);
  const tick = ticker(height, progress);

  const filterBorder = (x: number, y: number) => {
    const i = (y * width + x) * 4;
    const r0 = data[i] ?? 0;
    const g0 = data[i + 1] ?? 0;
    const b0 = data[i + 2] ?? 0;
    let sum = 0;
    let sr0 = 0;
    let sg0 = 0;
    let sb0 = 0;
    for (let dy = -r; dy <= r; dy++) {
      const ny = y + dy < 0 ? 0 : y + dy >= height ? height - 1 : y + dy;
      const rowBase = ny * width;
      const wRow = (dy + r) * size + r;
      for (let dx = -r; dx <= r; dx++) {
        const nx = x + dx < 0 ? 0 : x + dx >= width ? width - 1 : x + dx;
        const j = (rowBase + nx) * 4;
        const rr = data[j] ?? 0;
        const gg = data[j + 1] ?? 0;
        const bb = data[j + 2] ?? 0;
        const dr = rr - r0;
        const dg = gg - g0;
        const db = bb - b0;
        const d = dr * dr + dg * dg + db * db;
        if (d > maxD) continue;
        const w = (spatial[wRow + dx] ?? 0) * (range[d] ?? 0);
        sum += w;
        sr0 += rr * w;
        sg0 += gg * w;
        sb0 += bb * w;
      }
    }
    // The centre pixel always weighs 1, so the sum is never 0.
    out[i] = Math.round(sr0 / sum);
    out[i + 1] = Math.round(sg0 / sum);
    out[i + 2] = Math.round(sb0 / sum);
    out[i + 3] = data[i + 3] ?? 0;
  };

  const hasInterior = width > 2 * r && height > 2 * r;
  const rowStride = width * 4;
  const xEnd = width - r;
  const yEnd = height - r;

  for (let y = 0; y < height; y++) {
    if (hasInterior && y >= r && y < yEnd) {
      for (let x = 0; x < r; x++) filterBorder(x, y);
      const yOffset = y * rowStride;
      for (let x = r; x < xEnd; x++) {
        const i = yOffset + x * 4;
        const r0 = data[i]!;
        const g0 = data[i + 1]!;
        const b0 = data[i + 2]!;
        let sum = 0;
        let sr0 = 0;
        let sg0 = 0;
        let sb0 = 0;
        let rowJ = (y - r) * rowStride + (x - r) * 4;
        let wIdx = 0;
        for (let dy = 0; dy < size; dy++) {
          let j = rowJ;
          for (let dx = 0; dx < size; dx++, j += 4, wIdx++) {
            const rr = data[j]!;
            const gg = data[j + 1]!;
            const bb = data[j + 2]!;
            const dr = rr - r0;
            const dg = gg - g0;
            const db = bb - b0;
            const d = dr * dr + dg * dg + db * db;
            if (d > maxD) continue;
            const w = spatial[wIdx]! * range[d]!;
            sum += w;
            sr0 += rr * w;
            sg0 += gg * w;
            sb0 += bb * w;
          }
          rowJ += rowStride;
        }
        // The centre pixel always weighs 1, so the sum is never 0.
        out[i] = Math.round(sr0 / sum);
        out[i + 1] = Math.round(sg0 / sum);
        out[i + 2] = Math.round(sb0 / sum);
        out[i + 3] = data[i + 3]!;
      }
      for (let x = xEnd; x < width; x++) filterBorder(x, y);
    } else {
      for (let x = 0; x < width; x++) filterBorder(x, y);
    }
    tick(y);
  }
  return { width, height, data: out };
}

/** `original` moved `amount` (0 to 100 %) of the way to `filtered`. Alpha from `filtered`. */
export function blend(original: Pixels, filtered: Pixels, amount: number): Pixels {
  const t = Math.min(1, Math.max(0, Number.isFinite(amount) ? amount / 100 : 1));
  if (t === 1) return filtered;
  const out = new Uint8ClampedArray(filtered.data.length);
  for (let i = 0; i < out.length; i++) {
    const a = original.data[i] ?? 0;
    out[i] = (i & 3) === 3 ? (filtered.data[i] ?? 0) : a + ((filtered.data[i] ?? 0) - a) * t;
  }
  return { width: filtered.width, height: filtered.height, data: out };
}

/** The whole job, as the worker runs it. */
export function denoise(pixels: Pixels, options: Options, progress?: Progress): Pixels {
  if (options.method === 'bilateral')
    return bilateralFilter(pixels, options.radius, options.smoothing, progress);
  return blend(pixels, medianFilter(pixels, options.radius, progress), options.blend);
}
