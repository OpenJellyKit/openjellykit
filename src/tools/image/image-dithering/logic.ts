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

/** Nearest palette entry by squared RGB distance, remembered for every exact colour seen. */
function nearestIndex(palette: readonly Rgb[]): (r: number, g: number, b: number) => number {
  const cache = new Int8Array(1 << 24).fill(-1);
  return (r, g, b) => {
    const key = (r << 16) | (g << 8) | b;
    const hit = cache[key] ?? -1;
    if (hit >= 0) return hit;
    let best = 0;
    let bestDistance = Infinity;
    for (let i = 0; i < palette.length; i++) {
      const c = palette[i] ?? [0, 0, 0];
      const d = (c[0] - r) ** 2 + (c[1] - g) ** 2 + (c[2] - b) ** 2;
      if (d < bestDistance) {
        bestDistance = d;
        best = i;
      }
    }
    cache[key] = best;
    return best;
  };
}

const clampByte = (v: number) => (v <= 0 ? 0 : v >= 255 ? 255 : Math.round(v));

/** [dx, dy, weight] for each error-diffusion method. Atkinson passes on only 6/8 of the error. */
const KERNELS: Record<'floyd-steinberg' | 'atkinson', [number, number, number][]> = {
  'floyd-steinberg': [
    [1, 0, 7 / 16],
    [-1, 1, 3 / 16],
    [0, 1, 5 / 16],
    [1, 1, 1 / 16],
  ],
  atkinson: [
    [1, 0, 1 / 8],
    [2, 0, 1 / 8],
    [-1, 1, 1 / 8],
    [0, 1, 1 / 8],
    [1, 1, 1 / 8],
    [0, 2, 1 / 8],
  ],
};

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

  const kernel = KERNELS[method];
  // Three rolling rows of carried error (this row and the next two), three channels each.
  const rows = [0, 1, 2].map(() => new Float32Array(width * 3));
  for (let y = 0; y < height; y++) {
    const here = rows[y % 3] ?? new Float32Array(0);
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      const a = data[i + 3] ?? 0;
      out[i + 3] = a;
      if (a === 0) continue;
      const r = clampByte((data[i] ?? 0) + (here[x * 3] ?? 0));
      const g = clampByte((data[i + 1] ?? 0) + (here[x * 3 + 1] ?? 0));
      const b = clampByte((data[i + 2] ?? 0) + (here[x * 3 + 2] ?? 0));
      const c = palette[nearest(r, g, b)] ?? [0, 0, 0];
      out[i] = c[0];
      out[i + 1] = c[1];
      out[i + 2] = c[2];
      const er = r - c[0];
      const eg = g - c[1];
      const eb = b - c[2];
      for (const [dx, dy, w] of kernel) {
        const nx = x + dx;
        const ny = y + dy;
        if (nx < 0 || nx >= width || ny >= height) continue;
        const target = rows[ny % 3];
        if (!target) continue;
        target[nx * 3] = (target[nx * 3] ?? 0) + er * w;
        target[nx * 3 + 1] = (target[nx * 3 + 1] ?? 0) + eg * w;
        target[nx * 3 + 2] = (target[nx * 3 + 2] ?? 0) + eb * w;
      }
    }
    here.fill(0);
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
