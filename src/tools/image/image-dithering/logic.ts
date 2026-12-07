import { quantizePixels } from '@/engines/color-quantize';
import { bayerMatrix, type Pixels, type Progress, type Rgb } from '@/engines/pixel-effects';
import { ToolError } from '@/lib/errors';
import { code } from '@/lib/strings';
import type { Options } from './options';
import { s } from './strings';

/** Added to the file name: "beach.jpg" becomes "beach-dithered.png". */
export const SUFFIX = code`dithered`;

export type Method = Options['method'];

export const MIN_CUSTOM = 2;
export const MAX_CUSTOM = 32;

/** The fixed palettes, darkest first. */
export const PALETTES: Record<'mono' | 'gray4' | 'green4' | 'rgb8', Rgb[]> = {
  mono: [
    [0, 0, 0],
    [255, 255, 255],
  ],
  gray4: [
    [0, 0, 0],
    [85, 85, 85],
    [170, 170, 170],
    [255, 255, 255],
  ],
  green4: [
    [16, 52, 22],
    [54, 102, 44],
    [134, 168, 60],
    [198, 216, 128],
  ],
  rgb8: [
    [0, 0, 0],
    [0, 0, 255],
    [255, 0, 0],
    [255, 0, 255],
    [0, 255, 0],
    [0, 255, 255],
    [255, 255, 0],
    [255, 255, 255],
  ],
};

const HEX = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i;

/** "#123 #a1b2c3, 0f0f0f" -> colours. Throws a ToolError naming the first word that is not one. */
export function parsePalette(text: string): Rgb[] {
  const tokens = text.split(/[\s,;]+/).filter(Boolean);
  const colors: Rgb[] = [];
  for (const token of tokens) {
    const match = HEX.exec(token);
    if (!match) throw new ToolError(s.notAColor(token.slice(0, 40)));
    let hex = match[1] ?? '';
    if (hex.length === 3) hex = hex.replace(/./g, (c) => c + c);
    const n = parseInt(hex, 16);
    colors.push([(n >> 16) & 0xff, (n >> 8) & 0xff, n & 0xff]);
  }
  const unique = [...new Map(colors.map((c) => [c.join(), c])).values()];
  if (unique.length < MIN_CUSTOM) throw new ToolError(s.tooFewColors);
  if (unique.length > MAX_CUSTOM) throw new ToolError(s.tooManyColors(MAX_CUSTOM));
  return unique;
}

/** The palette the options ask for. `adaptive` looks at the picture itself. */
export function resolvePalette(options: Options, pixels: Pixels): Rgb[] {
  if (options.palette === 'custom') return parsePalette(options.custom);
  if (options.palette === 'adaptive') {
    const count = Math.round(Math.min(32, Math.max(2, options.colors)));
    const found = quantizePixels(pixels.data, { count, method: 'kmeans' });
    const colors = found.colors.map((c): Rgb => [c.r, c.g, c.b]);
    // A picture of one flat colour still gets a palette of two, so there is something to dither.
    if (colors.length < 2) colors.push(colors[0]?.[0] === 0 ? [255, 255, 255] : [0, 0, 0]);
    return colors;
  }
  return PALETTES[options.palette];
}

/**
 * How far an ordered pattern pushes a value: the mean gap between palette colours, scaled so that
 * black and white get the full 0 to 255 range and n evenly spaced greys get 255 / (n - 1).
 */
export function orderedSpread(palette: readonly Rgb[]): number {
  if (palette.length < 2) return 0;
  let total = 0;
  for (const a of palette) {
    let best = Infinity;
    for (const b of palette) {
      if (a === b) continue;
      const d = (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2;
      if (d < best) best = d;
    }
    total += Math.sqrt(best);
  }
  return total / palette.length / Math.sqrt(3);
}

/**
 * Nearest palette entry by integer perceptual redmean distance. Small palettes (≤ 4 colours)
 * scan directly with no table; larger palettes cache answers in a 6-bit-per-channel LUT (256 KB).
 */
function nearestIndex(palette: readonly Rgb[]): (r: number, g: number, b: number) => number {
  const len = palette.length;
  if (len <= 1) return () => 0;
  const palR = new Int32Array(len);
  const palG = new Int32Array(len);
  const palB = new Int32Array(len);
  for (let i = 0; i < len; i++) {
    const c = palette[i];
    palR[i] = c ? c[0] : 0;
    palG[i] = c ? c[1] : 0;
    palB[i] = c ? c[2] : 0;
  }

  const scan = (r: number, g: number, b: number): number => {
    let best = 0;
    let bestDistance = Infinity;
    for (let i = 0; i < len; i++) {
      const pr = palR[i]!;
      const pg = palG[i]!;
      const pb = palB[i]!;
      const rmean = (r + pr) >> 1;
      const dr = r - pr;
      const dg = g - pg;
      const db = b - pb;
      const d = (((512 + rmean) * dr * dr) >> 8) + 4 * dg * dg + (((767 - rmean) * db * db) >> 8);
      if (d < bestDistance) {
        bestDistance = d;
        best = i;
        if (d === 0) break;
      }
    }
    return best;
  };

  if (len <= 4) return scan;

  // Zero-initialised 6-bit-per-channel LUT storing `index + 1` (0 means uncached).
  const cache = len <= 255 ? new Uint8Array(1 << 18) : new Uint16Array(1 << 18);
  return (r, g, b) => {
    const r6 = r >> 2;
    const g6 = g >> 2;
    const b6 = b >> 2;
    const key = (r6 << 12) | (g6 << 6) | b6;
    const hit = cache[key]!;
    if (hit !== 0) return hit - 1;
    // Evaluate at the 6-bit cell centre so results are independent of pixel visit order.
    const best = scan((r6 << 2) | 2, (g6 << 2) | 2, (b6 << 2) | 2);
    cache[key] = best + 1;
    return best;
  };
}

const clampByte = (v: number) => (v <= 0 ? 0 : v >= 255 ? 255 : Math.round(v));

/**
 * Reduces every pixel to a palette colour, spreading the difference as `method` says. Alpha is
 * kept; fully transparent pixels are left as they are and pass no error on.
 */
export function dither(
  pixels: Pixels,
  palette: readonly Rgb[],
  method: Method,
  progress?: Progress,
): Pixels {
  const { width, height, data } = pixels;
  const out = new Uint8ClampedArray(data.length);
  if (palette.length === 0 || width === 0 || height === 0)
    return { width, height, data: out.fill(0) };
  const nearest = nearestIndex(palette);
  const every = Math.max(1, Math.floor(height / 50));

  if (method === 'ordered') {
    const matrix = bayerMatrix(8);
    const spread = orderedSpread(palette);
    for (let y = 0; y < height; y++) {
      const row = matrix[y & 7] ?? [];
      for (let x = 0; x < width; x++) {
        const i = (y * width + x) * 4;
        const a = data[i + 3] ?? 0;
        out[i + 3] = a;
        if (a === 0) continue;
        const t = (((row[x & 7] ?? 0) + 0.5) / 64 - 0.5) * spread;
        const c =
          palette[
            nearest(
              clampByte((data[i] ?? 0) + t),
              clampByte((data[i + 1] ?? 0) + t),
              clampByte((data[i + 2] ?? 0) + t),
            )
          ] ?? palette[0];
        out[i] = c?.[0] ?? 0;
        out[i + 1] = c?.[1] ?? 0;
        out[i + 2] = c?.[2] ?? 0;
      }
      if (progress && y % every === 0) progress(y / height);
    }
    return { width, height, data: out };
  }

  const lastX = width - 1;

  if (method === 'floyd-steinberg') {
    // Two rolling rows with serpentine scanning (alternating direction each row) to break up worms.
    let curr = new Float32Array(width * 3);
    let next = new Float32Array(width * 3);
    for (let y = 0; y < height; y++) {
      const rowBase = y * width;
      if ((y & 1) === 0) {
        for (let x = 0; x < width; x++) {
          const i = (rowBase + x) * 4;
          const a = data[i + 3] ?? 0;
          out[i + 3] = a;
          if (a === 0) continue;
          const e = x * 3;
          const r = clampByte((data[i] ?? 0) + curr[e]!);
          const g = clampByte((data[i + 1] ?? 0) + curr[e + 1]!);
          const b = clampByte((data[i + 2] ?? 0) + curr[e + 2]!);
          const c = palette[nearest(r, g, b)] ?? palette[0]!;
          out[i] = c[0];
          out[i + 1] = c[1];
          out[i + 2] = c[2];
          const er = r - c[0];
          const eg = g - c[1];
          const eb = b - c[2];
          if (x < lastX) {
            const r1 = e + 3;
            curr[r1] = curr[r1]! + er * (7 / 16);
            curr[r1 + 1] = curr[r1 + 1]! + eg * (7 / 16);
            curr[r1 + 2] = curr[r1 + 2]! + eb * (7 / 16);
            next[r1] = next[r1]! + er * (1 / 16);
            next[r1 + 1] = next[r1 + 1]! + eg * (1 / 16);
            next[r1 + 2] = next[r1 + 2]! + eb * (1 / 16);
          }
          if (x > 0) {
            const l1 = e - 3;
            next[l1] = next[l1]! + er * (3 / 16);
            next[l1 + 1] = next[l1 + 1]! + eg * (3 / 16);
            next[l1 + 2] = next[l1 + 2]! + eb * (3 / 16);
          }
          next[e] = next[e]! + er * (5 / 16);
          next[e + 1] = next[e + 1]! + eg * (5 / 16);
          next[e + 2] = next[e + 2]! + eb * (5 / 16);
        }
      } else {
        for (let x = lastX; x >= 0; x--) {
          const i = (rowBase + x) * 4;
          const a = data[i + 3] ?? 0;
          out[i + 3] = a;
          if (a === 0) continue;
          const e = x * 3;
          const r = clampByte((data[i] ?? 0) + curr[e]!);
          const g = clampByte((data[i + 1] ?? 0) + curr[e + 1]!);
          const b = clampByte((data[i + 2] ?? 0) + curr[e + 2]!);
          const c = palette[nearest(r, g, b)] ?? palette[0]!;
          out[i] = c[0];
          out[i + 1] = c[1];
          out[i + 2] = c[2];
          const er = r - c[0];
          const eg = g - c[1];
          const eb = b - c[2];
          if (x > 0) {
            const l1 = e - 3;
            curr[l1] = curr[l1]! + er * (7 / 16);
            curr[l1 + 1] = curr[l1 + 1]! + eg * (7 / 16);
            curr[l1 + 2] = curr[l1 + 2]! + eb * (7 / 16);
            next[l1] = next[l1]! + er * (1 / 16);
            next[l1 + 1] = next[l1 + 1]! + eg * (1 / 16);
            next[l1 + 2] = next[l1 + 2]! + eb * (1 / 16);
          }
          if (x < lastX) {
            const r1 = e + 3;
            next[r1] = next[r1]! + er * (3 / 16);
            next[r1 + 1] = next[r1 + 1]! + eg * (3 / 16);
            next[r1 + 2] = next[r1 + 2]! + eb * (3 / 16);
          }
          next[e] = next[e]! + er * (5 / 16);
          next[e + 1] = next[e + 1]! + eg * (5 / 16);
          next[e + 2] = next[e + 2]! + eb * (5 / 16);
        }
      }
      curr.fill(0);
      const swap = curr;
      curr = next;
      next = swap;
      if (progress && y % every === 0) progress(y / height);
    }
    return { width, height, data: out };
  }

  // Atkinson: passes 6/8 of the error (1/8 to six neighbours across this and the next two rows).
  let row0 = new Float32Array(width * 3);
  let row1 = new Float32Array(width * 3);
  let row2 = new Float32Array(width * 3);
  const secondLastX = width - 2;
  for (let y = 0; y < height; y++) {
    const rowBase = y * width;
    for (let x = 0; x < width; x++) {
      const i = (rowBase + x) * 4;
      const a = data[i + 3] ?? 0;
      out[i + 3] = a;
      if (a === 0) continue;
      const e = x * 3;
      const r = clampByte((data[i] ?? 0) + row0[e]!);
      const g = clampByte((data[i + 1] ?? 0) + row0[e + 1]!);
      const b = clampByte((data[i + 2] ?? 0) + row0[e + 2]!);
      const c = palette[nearest(r, g, b)] ?? palette[0]!;
      out[i] = c[0];
      out[i + 1] = c[1];
      out[i + 2] = c[2];
      const er = (r - c[0]) * 0.125;
      const eg = (g - c[1]) * 0.125;
      const eb = (b - c[2]) * 0.125;
      if (x < lastX) {
        const r1 = e + 3;
        row0[r1] = row0[r1]! + er;
        row0[r1 + 1] = row0[r1 + 1]! + eg;
        row0[r1 + 2] = row0[r1 + 2]! + eb;
        row1[r1] = row1[r1]! + er;
        row1[r1 + 1] = row1[r1 + 1]! + eg;
        row1[r1 + 2] = row1[r1 + 2]! + eb;
      }
      if (x < secondLastX) {
        const r2 = e + 6;
        row0[r2] = row0[r2]! + er;
        row0[r2 + 1] = row0[r2 + 1]! + eg;
        row0[r2 + 2] = row0[r2 + 2]! + eb;
      }
      if (x > 0) {
        const l1 = e - 3;
        row1[l1] = row1[l1]! + er;
        row1[l1 + 1] = row1[l1 + 1]! + eg;
        row1[l1 + 2] = row1[l1 + 2]! + eb;
      }
      row1[e] = row1[e]! + er;
      row1[e + 1] = row1[e + 1]! + eg;
      row1[e + 2] = row1[e + 2]! + eb;
      row2[e] = row2[e]! + er;
      row2[e + 1] = row2[e + 1]! + eg;
      row2[e + 2] = row2[e + 2]! + eb;
    }
    row0.fill(0);
    const recycled = row0;
    row0 = row1;
    row1 = row2;
    row2 = recycled;
    if (progress && y % every === 0) progress(y / height);
  }
  return { width, height, data: out };
}

/** Averages each `size` × `size` block into one pixel (edge blocks are partial). */
export function shrink(pixels: Pixels, size: number): Pixels {
  const { width, height, data } = pixels;
  const w = Math.ceil(width / size);
  const h = Math.ceil(height / size);
  const out = new Uint8ClampedArray(w * h * 4);
  for (let by = 0; by < h; by++) {
    for (let bx = 0; bx < w; bx++) {
      let r = 0;
      let g = 0;
      let b = 0;
      let a = 0;
      let n = 0;
      for (let y = by * size; y < Math.min(height, (by + 1) * size); y++) {
        for (let x = bx * size; x < Math.min(width, (bx + 1) * size); x++) {
          const i = (y * width + x) * 4;
          const alpha = data[i + 3] ?? 0;
          // Weighted by alpha, so an invisible pixel's colour does not tint its block.
          r += (data[i] ?? 0) * alpha;
          g += (data[i + 1] ?? 0) * alpha;
          b += (data[i + 2] ?? 0) * alpha;
          a += alpha;
          n++;
        }
      }
      const o = (by * w + bx) * 4;
      if (a > 0) {
        out[o] = r / a;
        out[o + 1] = g / a;
        out[o + 2] = b / a;
      }
      out[o + 3] = n ? a / n : 0;
    }
  }
  return { width: w, height: h, data: out };
}

/** Blows `small` up by `size` (nearest neighbour), cropped to `width` × `height`. */
export function enlarge(small: Pixels, size: number, width: number, height: number): Pixels {
  const out = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    const sy = Math.floor(y / size);
    for (let x = 0; x < width; x++) {
      const si = (sy * small.width + Math.floor(x / size)) * 4;
      const o = (y * width + x) * 4;
      out[o] = small.data[si] ?? 0;
      out[o + 1] = small.data[si + 1] ?? 0;
      out[o + 2] = small.data[si + 2] ?? 0;
      out[o + 3] = small.data[si + 3] ?? 0;
    }
  }
  return { width, height, data: out };
}

/** The whole job: palette, optional block size, dithering. What the worker runs. */
export function ditherImage(pixels: Pixels, options: Options, progress?: Progress): Pixels {
  const palette = resolvePalette(options, pixels);
  const size = Math.round(Math.min(8, Math.max(1, options.pixelSize)));
  if (size === 1) return dither(pixels, palette, options.method, progress);
  const small = dither(shrink(pixels, size), palette, options.method, progress);
  return enlarge(small, size, pixels.width, pixels.height);
}
