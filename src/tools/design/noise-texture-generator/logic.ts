import { ToolError } from '@/lib/errors';
import type { Options } from './options';
import { s } from './strings';

/** Largest edge. 2048 × 2048 stays well inside every browser's canvas limit, iPhones included. */
export const MAX_EDGE = 2048;

/** mulberry32: a small, fast, seedable generator. Textures need repeatability, not secrecy. */
export function seededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hexToRgb(hex: string): [number, number, number] {
  const match = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex);
  if (!match) return [0, 0, 0];
  return [
    Number.parseInt(match[1] ?? '0', 16),
    Number.parseInt(match[2] ?? '0', 16),
    Number.parseInt(match[3] ?? '0', 16),
  ];
}

export function dimensions(options: Options): { width: number; height: number } {
  const edge = (value: number) =>
    Number.isFinite(value) ? Math.min(MAX_EDGE, Math.max(1, Math.round(value))) : 512;
  return { width: edge(options.width), height: edge(options.height) };
}

/**
 * RGBA pixels of the texture, row by row. Each grain-sized block gets one random
 * value; the noise is laid over the background at the chosen strength, or kept as
 * its own alpha when the background is transparent.
 */
export function renderNoise(
  width: number,
  height: number,
  options: Options,
): Uint8ClampedArray<ArrayBuffer> {
  if (
    !Number.isInteger(width) ||
    !Number.isInteger(height) ||
    width < 1 ||
    height < 1 ||
    width > MAX_EDGE ||
    height > MAX_EDGE
  )
    throw new ToolError(s.badSize(MAX_EDGE));
  const grain = Math.min(8, Math.max(1, Math.round(options.grain) || 1));
  const strength = Math.min(100, Math.max(0, options.opacity || 0)) / 100;
  const random = seededRandom(Math.round(options.seed) || 0);
  const [br, bg, bb] = hexToRgb(options.background);
  const [tr, tg, tb] = hexToRgb(options.tint);
  const transparent = options.transparent;

  const columns = Math.ceil(width / grain);
  const rows = Math.ceil(height / grain);
  // One RGBA sample per block, then spread across its pixels.
  const block = new Uint8ClampedArray(columns * 4);
  const out = new Uint8ClampedArray(width * height * 4);

  for (let row = 0; row < rows; row += 1) {
    for (let column = 0; column < columns; column += 1) {
      let r: number;
      let g: number;
      let b: number;
      let alpha = strength;
      if (options.mode === 'color') {
        r = Math.floor(random() * 256);
        g = Math.floor(random() * 256);
        b = Math.floor(random() * 256);
      } else if (options.mode === 'tint') {
        r = tr;
        g = tg;
        b = tb;
        alpha = strength * random();
      } else {
        r = g = b = Math.floor(random() * 256);
      }
      const at = column * 4;
      if (transparent) {
        block[at] = r;
        block[at + 1] = g;
        block[at + 2] = b;
        block[at + 3] = alpha * 255;
      } else {
        block[at] = br + (r - br) * alpha;
        block[at + 1] = bg + (g - bg) * alpha;
        block[at + 2] = bb + (b - bb) * alpha;
        block[at + 3] = 255;
      }
    }
    const top = row * grain;
    const bottom = Math.min(height, top + grain);
    for (let y = top; y < bottom; y += 1) {
      const line = y * width * 4;
      for (let x = 0; x < width; x += 1) {
        const from = Math.floor(x / grain) * 4;
        const to = line + x * 4;
        out[to] = block[from] ?? 0;
        out[to + 1] = block[from + 1] ?? 0;
        out[to + 2] = block[from + 2] ?? 0;
        out[to + 3] = block[from + 3] ?? 0;
      }
    }
  }
  return out;
}

export function describeNoise(options: Options): string {
  const { width, height } = dimensions(options);
  return s.describe(width, height, Math.round(options.opacity));
}
