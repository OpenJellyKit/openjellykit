import { ToolError } from '@/lib/errors';
import { baseName } from '@/lib/files';
import { code } from '@/lib/strings';
import type { Options } from './options';
import { s } from './strings';

/** Longest side worked on. A phone photo is reduced to this; the signature stays sharp. */
export const WORK_SIDE = 3600;
/** Most pixels worked on. With the widest padding the PNG stays within an iPhone canvas (4096²). */
export const WORK_PIXELS = WORK_SIDE * WORK_SIDE;

export type ExtractOptions = Pick<
  Options,
  'sensitivity' | 'ink' | 'color' | 'despeckle' | 'trim' | 'padding'
>;

export type Extracted = {
  data: Uint8ClampedArray;
  width: number;
  height: number;
  /** Pixels kept as ink (any opacity). */
  inkPixels: number;
};

const INK_COLORS = { black: '#000000', blue: '#1d3a9a' } as const;

/** The size to work at: the same shape, within `WORK_SIDE` and `WORK_PIXELS`, never enlarged. */
export function workingSize(width: number, height: number): { width: number; height: number } {
  const scale = Math.min(
    1,
    WORK_SIDE / Math.max(1, width, height),
    Math.sqrt(WORK_PIXELS / Math.max(1, width * height)),
  );
  return {
    width: Math.max(1, Math.floor(width * scale)),
    height: Math.max(1, Math.floor(height * scale)),
  };
}

/** Bradley's threshold fraction: how much darker than its surroundings a pixel must be. */
export function thresholdFraction(sensitivity: number): number {
  const clamped = Math.min(100, Math.max(1, sensitivity));
  return 0.35 - (clamped / 100) * 0.3;
}

function parseHex(hex: string): [number, number, number] | null {
  const match = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!match) return null;
  const value = parseInt(match[1]!, 16);
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
}

function inkColor(options: ExtractOptions): [number, number, number] | null {
  if (options.ink === 'original') return null;
  if (options.ink === 'custom') return parseHex(options.color) ?? [0, 0, 0];
  return parseHex(INK_COLORS[options.ink]);
}

/** Lightness 0 to 255, with transparent areas counted as white paper. */
function lightness(rgba: Uint8ClampedArray, pixels: number): Uint8Array {
  const out = new Uint8Array(pixels);
  for (let i = 0; i < pixels; i += 1) {
    const at = i * 4;
    const luma = 0.299 * rgba[at]! + 0.587 * rgba[at + 1]! + 0.114 * rgba[at + 2]!;
    const alpha = rgba[at + 3]! / 255;
    out[i] = Math.round(luma * alpha + 255 * (1 - alpha));
  }
  return out;
}

/**
 * Opacity of each pixel as ink, 0 to 255, by adaptive (Bradley) thresholding: a pixel is ink when
 * it is darker than the mean of the square around it by more than the threshold fraction. Using
 * the local mean, not one global level, copes with shadows and uneven light across the paper.
 * Edges get partial opacity, so the strokes stay smooth.
 */
export function inkAlpha(
  light: Uint8Array,
  width: number,
  height: number,
  sensitivity: number,
): Uint8Array {
  const t = thresholdFraction(sensitivity);
  const radius = Math.max(7, Math.round(Math.min(width, height) / 16));
  const stride = width + 1;
  const cells = stride * (height + 1);
  const sums = width * height <= WORK_PIXELS ? new Uint32Array(cells) : new Float64Array(cells);
  for (let y = 0; y < height; y += 1) {
    let row = 0;
    for (let x = 0; x < width; x += 1) {
      row += light[y * width + x]!;
      sums[(y + 1) * stride + x + 1] = sums[y * stride + x + 1]! + row;
    }
  }
  const alpha = new Uint8Array(width * height);
  for (let y = 0; y < height; y += 1) {
    const y0 = Math.max(0, y - radius);
    const y1 = Math.min(height, y + radius + 1);
    for (let x = 0; x < width; x += 1) {
      const x0 = Math.max(0, x - radius);
      const x1 = Math.min(width, x + radius + 1);
      const total =
        sums[y1 * stride + x1]! -
        sums[y0 * stride + x1]! -
        sums[y1 * stride + x0]! +
        sums[y0 * stride + x0]!;
      const mean = total / ((x1 - x0) * (y1 - y0));
      const threshold = mean * (1 - t);
      const value = light[y * width + x]!;
      if (value >= threshold) continue;
      // Fully opaque once a pixel is a third darker than the threshold.
      const strength = (threshold - value) / Math.max(1, threshold / 3);
      alpha[y * width + x] = Math.min(255, Math.round(strength * 255));
    }
  }
  return alpha;
}

/** Smallest connected patch of ink that is kept: a pen dot, scaled with the picture. */
export function speckSize(width: number, height: number): number {
  return Math.max(4, Math.round((width * height) / 250_000));
}

/** Clears connected patches (8-neighbour) of ink smaller than `minSize` pixels. */
export function removeSpecks(
  alpha: Uint8Array,
  width: number,
  height: number,
  minSize: number,
): void {
  const seen = new Uint8Array(alpha.length);
  const stack = new Int32Array(alpha.length);
  const patch: number[] = [];
  for (let start = 0; start < alpha.length; start += 1) {
    if (!alpha[start] || seen[start]) continue;
    let top = 0;
    stack[top++] = start;
    seen[start] = 1;
    patch.length = 0;
    let size = 0;
    while (top) {
      const index = stack[--top]!;
      size += 1;
      // Only a patch that turns out small is cleared, so only that many indices are kept.
      if (size < minSize) patch.push(index);
      const x = index % width;
      const y = (index - x) / width;
      for (let dy = -1; dy <= 1; dy += 1) {
        const ny = y + dy;
        if (ny < 0 || ny >= height) continue;
        for (let dx = -1; dx <= 1; dx += 1) {
          const nx = x + dx;
          if (nx < 0 || nx >= width) continue;
          const next = ny * width + nx;
          if (alpha[next] && !seen[next]) {
            seen[next] = 1;
            stack[top++] = next;
          }
        }
      }
    }
    if (size < minSize) for (const index of patch) alpha[index] = 0;
  }
}

/**
 * Separates ink from paper. Returns transparent-background RGBA, trimmed to the ink with padding
 * when asked. Throws a `ToolError` when no ink is found.
 */
export function extractSignature(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  options: ExtractOptions,
): Extracted {
  const pixels = width * height;
  const light = lightness(rgba, pixels);
  const alpha = inkAlpha(light, width, height, options.sensitivity);
  if (options.despeckle) removeSpecks(alpha, width, height, speckSize(width, height));

  let left = width;
  let top = height;
  let right = -1;
  let bottom = -1;
  let inkPixels = 0;
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      if (!alpha[y * width + x]) continue;
      inkPixels += 1;
      if (x < left) left = x;
      if (x > right) right = x;
      if (y < top) top = y;
      if (y > bottom) bottom = y;
    }
  }
  if (!inkPixels) throw new ToolError(s.noInk);

  const pad = options.trim ? Math.max(0, Math.min(200, Math.round(options.padding))) : 0;
  const fromX = options.trim ? left : 0;
  const fromY = options.trim ? top : 0;
  const innerWidth = options.trim ? right - left + 1 : width;
  const innerHeight = options.trim ? bottom - top + 1 : height;
  const outWidth = innerWidth + pad * 2;
  const outHeight = innerHeight + pad * 2;
  const out = new Uint8ClampedArray(outWidth * outHeight * 4);
  const color = inkColor(options);
  for (let y = 0; y < innerHeight; y += 1) {
    for (let x = 0; x < innerWidth; x += 1) {
      const source = (fromY + y) * width + fromX + x;
      const a = alpha[source]!;
      if (!a) continue;
      const at = ((y + pad) * outWidth + x + pad) * 4;
      if (color) {
        out[at] = color[0];
        out[at + 1] = color[1];
        out[at + 2] = color[2];
      } else {
        out[at] = rgba[source * 4]!;
        out[at + 1] = rgba[source * 4 + 1]!;
        out[at + 2] = rgba[source * 4 + 2]!;
      }
      out[at + 3] = Math.round((a * rgba[source * 4 + 3]!) / 255);
    }
  }
  return { data: out, width: outWidth, height: outHeight, inkPixels };
}

/** "Scan 03.JPG" -> "Scan 03-signature.png". */
export function outputName(inputName: string): string {
  const stem = baseName(inputName.trim());
  return stem ? code`${stem}-signature.png` : code`signature.png`;
}
