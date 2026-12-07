import { ToolError } from '@/lib/errors';
import { s } from './strings';

/** 8-bit sRGB channels. */
export type Rgb = { r: number; g: number; b: number };

/** What a keying pass did, counted over the whole picture. */
export type KeyStats = {
  /** Pixels that ended fully transparent (including any that already were). */
  cleared: number;
  /** Pixels made partly transparent by the soft edge. */
  softened: number;
  /** Pixels whose colour was changed by spill suppression. */
  despilled: number;
  total: number;
};

/** "#00b140" or "#0b4" (any case, optional #) to channels. Throws a `ToolError` otherwise. */
export function parseHexColor(value: string): Rgb {
  const hex = value.trim().replace(/^#/, '');
  const full =
    /^[0-9a-f]{3}$/i.test(hex) && hex.length === 3
      ? hex
          .split('')
          .map((digit) => digit + digit)
          .join('')
      : hex;
  if (!/^[0-9a-f]{6}$/i.test(full)) throw new ToolError(s.badColor(value));
  const n = Number.parseInt(full, 16);
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
}

/** Channels to lower-case "#rrggbb". */
export function toHexColor({ r, g, b }: Rgb): string {
  return `#${((1 << 24) | (r << 16) | (g << 8) | b).toString(16).slice(1)}`;
}

function checkPixels(data: Uint8ClampedArray, width: number, height: number): void {
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1) {
    throw new ToolError(s.badSize);
  }
  if (data.length !== width * height * 4) throw new ToolError(s.sizeMismatch);
}

/**
 * The alpha multiplier for a pixel `distance` from the key: 0 within `inner`, 1 from
 * `inner + band` on, a straight ramp between. With no band the edge is hard.
 */
export function rampAlpha(distance: number, inner: number, band: number): number {
  if (distance <= inner) return 0;
  if (band <= 0 || distance >= inner + band) return 1;
  return (distance - inner) / band;
}

function percent(value: number): number {
  return Number.isFinite(value) ? Math.min(100, Math.max(0, value)) / 100 : 0;
}

// ---------------------------------------------------------------------------------------------
// Chroma key: distance in the colour plane of YCbCr (BT.601), leaving brightness out, so greys,
// whites, blacks and skin tones all sit far from a saturated screen, and a dimmer patch of the
// screen sits closer to it than a plain RGB distance would put it.

function cb(r: number, g: number, b: number): number {
  return (-0.168736 * r - 0.331264 * g + 0.5 * b) / 255;
}

function cr(r: number, g: number, b: number): number {
  return (0.5 * r - 0.418688 * g - 0.081312 * b) / 255;
}

/** Distance between two colours' chroma, 0 (same hue and saturation) to about 0.8. */
export function chromaDistance(a: Rgb, b: Rgb): number {
  return Math.hypot(cb(a.r, a.g, a.b) - cb(b.r, b.g, b.b), cr(a.r, a.g, a.b) - cr(b.r, b.g, b.b));
}

/** Tolerance 100 % reaches this chroma distance: about grey, seen from a saturated screen. */
export const CHROMA_TOLERANCE_SPAN = 0.5;
/** Softness 100 % adds this much more as a partly transparent band. */
export const CHROMA_SOFTNESS_SPAN = 0.25;

export type ChromaKeyOptions = {
  key: Rgb;
  /** 0 to 100: how far from the key colour a pixel may be and still be removed. */
  tolerance: number;
  /** 0 to 100: width of the partly transparent band beyond the tolerance. */
  softness: number;
  /** 0 to 100: how strongly the key colour's tint is taken out of the pixels that stay. */
  spill: number;
};

/** Which channel the key colour is strongest in: the one spill suppression holds down. */
export function dominantChannel({ r, g, b }: Rgb): 0 | 1 | 2 {
  if (g >= r && g >= b) return 1;
  if (b >= r) return 2;
  return 0;
}

/**
 * Removes a green, blue or other screen colour, in place. Pixels within the tolerance become
 * transparent, those in the softness band partly so, and in every pixel that stays the key's
 * dominant channel is pulled down towards the other two by `spill`.
 */
export function chromaKey(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  options: ChromaKeyOptions,
): KeyStats {
  checkPixels(data, width, height);
  const inner = percent(options.tolerance) * CHROMA_TOLERANCE_SPAN;
  const band = percent(options.softness) * CHROMA_SOFTNESS_SPAN;
  const outer = inner + band;
  const innerSq = inner * inner;
  const outerSq = outer * outer;
  const spill = percent(options.spill);
  const keyCb = cb(options.key.r, options.key.g, options.key.b);
  const keyCr = cr(options.key.r, options.key.g, options.key.b);
  const channel = dominantChannel(options.key);
  const otherA = channel === 0 ? 1 : 0;
  const otherB = channel === 2 ? 1 : 2;
  const stats: KeyStats = { cleared: 0, softened: 0, despilled: 0, total: width * height };

  for (let i = 0; i < data.length; i += 4) {
    const r = data[i]!;
    const g = data[i + 1]!;
    const b = data[i + 2]!;
    const alpha = data[i + 3]!;
    if (alpha === 0) {
      stats.cleared++;
      continue;
    }
    const dCb = cb(r, g, b) - keyCb;
    const dCr = cr(r, g, b) - keyCr;
    const dSq = dCb * dCb + dCr * dCr;
    if (dSq <= innerSq) {
      data[i + 3] = 0;
      stats.cleared++;
      continue;
    }
    if (band > 0 && dSq < outerSq) {
      const factor = (Math.sqrt(dSq) - inner) / band;
      if (factor <= 0) {
        data[i + 3] = 0;
        stats.cleared++;
        continue;
      }
      if (factor < 1) {
        const next = Math.round(alpha * factor);
        data[i + 3] = next;
        if (next === 0) stats.cleared++;
        else stats.softened++;
      }
    }
    if (spill > 0) {
      const value = data[i + channel]!;
      const limit = (data[i + otherA]! + data[i + otherB]!) / 2;
      if (value > limit) {
        data[i + channel] = Math.round(value - spill * (value - limit));
        if (data[i + channel] !== value) stats.despilled++;
      }
    }
  }
  return stats;
}

// ---------------------------------------------------------------------------------------------
// Solid background: plain RGB distance, which suits a flat white, black or coloured backdrop.

const RGB_SPAN = Math.sqrt(3) * 255;

/** Euclidean RGB distance as a fraction of black-to-white: 0 to 1. */
export function rgbDistance(a: Rgb, b: Rgb): number {
  return Math.hypot(a.r - b.r, a.g - b.g, a.b - b.b) / RGB_SPAN;
}

/** Tolerance 100 % reaches this RGB distance; softness 100 % adds the same again. */
export const SOLID_TOLERANCE_SPAN = 0.5;
export const SOLID_SOFTNESS_SPAN = 0.25;

export type BackgroundMode = 'edges' | 'global';

export type RemoveBackgroundOptions = {
  color: Rgb;
  /**
   * `edges`: only background connected to the picture's border (a flood fill), so the same
   * colour inside the subject stays. `global`: every matching pixel, enclosed areas included.
   */
  mode: BackgroundMode;
  tolerance: number;
  softness: number;
};

/**
 * Makes a solid background colour transparent, in place. In `edges` mode the fill spreads from
 * every border pixel through 4-connected neighbours that are within tolerance plus softness, or
 * already transparent, so a soft band joins the fill rather than walling it in.
 */
export function removeBackground(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  options: RemoveBackgroundOptions,
): KeyStats {
  checkPixels(data, width, height);
  const inner = percent(options.tolerance) * SOLID_TOLERANCE_SPAN;
  const band = percent(options.softness) * SOLID_SOFTNESS_SPAN;
  const innerRgb = inner * RGB_SPAN;
  const outerRgb = (inner + band) * RGB_SPAN;
  const innerSq = innerRgb * innerRgb;
  const outerSq = outerRgb * outerRgb;
  const { r: kr, g: kg, b: kb } = options.color;
  const total = width * height;
  const stats: KeyStats = { cleared: 0, softened: 0, despilled: 0, total };

  if (options.mode === 'global') {
    for (let i = 0; i < data.length; i += 4) {
      const alpha = data[i + 3]!;
      if (alpha === 0) {
        stats.cleared++;
        continue;
      }
      const dr = data[i]! - kr;
      const dg = data[i + 1]! - kg;
      const db = data[i + 2]! - kb;
      const dSq = dr * dr + dg * dg + db * db;
      if (dSq <= innerSq) {
        data[i + 3] = 0;
        stats.cleared++;
      } else if (band > 0 && dSq < outerSq) {
        const factor = (Math.sqrt(dSq) / RGB_SPAN - inner) / band;
        if (factor <= 0) {
          data[i + 3] = 0;
          stats.cleared++;
        } else if (factor < 1) {
          const next = Math.round(alpha * factor);
          data[i + 3] = next;
          if (next === 0) stats.cleared++;
          else stats.softened++;
        }
      }
    }
    return stats;
  }

  // A pixel joins the fill when it is transparent or within reach of the key colour; the reach
  // is strict at the outer edge of the band, where the ramp would leave it untouched anyway.
  // Each pixel is visited at most once, so its alpha is updated inline without recomputing distance.
  const seen = new Uint8Array(total);
  const queue = new Int32Array(total);
  let head = 0;
  let tail = 0;
  const visit = (pixel: number): void => {
    if (seen[pixel]) return;
    seen[pixel] = 1;
    const i = pixel * 4;
    const alpha = data[i + 3]!;
    if (alpha === 0) {
      stats.cleared++;
      queue[tail++] = pixel;
      return;
    }
    const dr = data[i]! - kr;
    const dg = data[i + 1]! - kg;
    const db = data[i + 2]! - kb;
    const dSq = dr * dr + dg * dg + db * db;
    if (dSq <= innerSq) {
      data[i + 3] = 0;
      stats.cleared++;
      queue[tail++] = pixel;
    } else if (band > 0 && dSq < outerSq) {
      const factor = (Math.sqrt(dSq) / RGB_SPAN - inner) / band;
      if (factor < 1) {
        if (factor <= 0) {
          data[i + 3] = 0;
          stats.cleared++;
        } else {
          const next = Math.round(alpha * factor);
          data[i + 3] = next;
          if (next === 0) stats.cleared++;
          else stats.softened++;
        }
        queue[tail++] = pixel;
      }
    }
  };
  for (let x = 0; x < width; x++) {
    visit(x);
    visit((height - 1) * width + x);
  }
  for (let y = 1; y < height - 1; y++) {
    visit(y * width);
    visit(y * width + width - 1);
  }
  // Every pixel enters the queue at most once, so the loop is linear in the picture's size.
  while (head < tail) {
    const pixel = queue[head++]!;
    const x = pixel % width;
    if (x > 0) visit(pixel - 1);
    if (x < width - 1) visit(pixel + 1);
    if (pixel >= width) visit(pixel - width);
    if (pixel < total - width) visit(pixel + width);
  }
  return stats;
}

/**
 * The background colour, found from the border: the most common colour among the opaque border
 * pixels (grouped at 5 bits a channel so noise and JPEG ringing count together), averaged over
 * its group. Throws a `ToolError` when the whole border is already transparent.
 */
export function detectBackground(data: Uint8ClampedArray, width: number, height: number): Rgb {
  checkPixels(data, width, height);
  const counts = new Map<number, { n: number; r: number; g: number; b: number }>();
  const add = (pixel: number): void => {
    const i = pixel * 4;
    if (data[i + 3]! < 128) return;
    const r = data[i]!;
    const g = data[i + 1]!;
    const b = data[i + 2]!;
    const bucket = ((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3);
    const entry = counts.get(bucket);
    if (entry) {
      entry.n++;
      entry.r += r;
      entry.g += g;
      entry.b += b;
    } else counts.set(bucket, { n: 1, r, g, b });
  };
  for (let x = 0; x < width; x++) {
    add(x);
    if (height > 1) add((height - 1) * width + x);
  }
  for (let y = 1; y < height - 1; y++) {
    add(y * width);
    if (width > 1) add(y * width + width - 1);
  }
  let best: { n: number; r: number; g: number; b: number } | undefined;
  for (const entry of counts.values()) if (!best || entry.n > best.n) best = entry;
  if (!best) throw new ToolError(s.edgesTransparent, { detail: s.edgesTransparentDetail });
  return {
    r: Math.round(best.r / best.n),
    g: Math.round(best.g / best.n),
    b: Math.round(best.b / best.n),
  };
}
