import { ToolError } from '@/lib/errors';
import { s } from './strings';
import { applyLuts, luma601, type ChannelLuts, type Lut, type Pixels } from './tone';

/** sRGB-encoded byte to linear light, 0 to 1 (IEC 61966-2-1). */
export const SRGB_TO_LINEAR: Float64Array<ArrayBuffer> = (() => {
  const table = new Float64Array(256);
  for (let v = 0; v < 256; v++) {
    const c = v / 255;
    table[v] = c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  }
  return table;
})();

/** Linear light (0 to 1, clipped) to the nearest sRGB-encoded byte. */
export function linearToByte(linear: number): number {
  const c = Math.min(1, Math.max(0, Number.isFinite(linear) ? linear : 0));
  const encoded = c <= 0.0031308 ? c * 12.92 : 1.055 * Math.pow(c, 1 / 2.4) - 0.055;
  return Math.round(encoded * 255);
}

/** A colour in linear light, red, green, blue, each 0 to 1. */
export type LinearRgb = readonly [number, number, number];

/** Per-channel multipliers applied in linear light. */
export type Gains = readonly [number, number, number];

/** Gains never go past these, so a picture with almost none of one channel is not blown out. */
export const MIN_GAIN = 0.25;
export const MAX_GAIN = 4;

/** Share of the brightest visible pixels averaged by the white-patch method. */
export const WHITE_PATCH_SHARE = 0.01;

/** Rec. 709 relative luminance of a linear colour. */
export function luminance(rgb: LinearRgb): number {
  return 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2];
}

/**
 * Average colour, in linear light, of the pixels that are not fully transparent: the grey-world
 * reference. Throws when every pixel is transparent.
 */
export function grayWorldReference(pixels: Pixels): LinearRgb {
  const data = pixels.data;
  let r = 0;
  let g = 0;
  let b = 0;
  let count = 0;
  for (let i = 0; i < data.length; i += 4) {
    if ((data[i + 3] ?? 0) === 0) continue;
    r += SRGB_TO_LINEAR[data[i] ?? 0] ?? 0;
    g += SRGB_TO_LINEAR[data[i + 1] ?? 0] ?? 0;
    b += SRGB_TO_LINEAR[data[i + 2] ?? 0] ?? 0;
    count++;
  }
  if (count === 0) throw new ToolError(s.noVisiblePixels);
  return [r / count, g / count, b / count];
}

/**
 * Average colour, in linear light, of the brightest `share` of visible pixels by luma: the
 * white-patch reference. Pixels with a channel at 255 are left out while any others remain,
 * because a clipped channel no longer says what colour the light was.
 */
export function whitePatchReference(pixels: Pixels, share = WHITE_PATCH_SHARE): LinearRgb {
  const data = pixels.data;
  const isClipped = (i: number) => data[i] === 255 || data[i + 1] === 255 || data[i + 2] === 255;
  let visible = 0;
  let unclipped = 0;
  for (let i = 0; i < data.length; i += 4) {
    if ((data[i + 3] ?? 0) === 0) continue;
    visible++;
    if (!isClipped(i)) unclipped++;
  }
  if (visible === 0) throw new ToolError(s.noVisiblePixels);
  const useClipped = unclipped === 0;
  const counted = (i: number) => (data[i + 3] ?? 0) !== 0 && (useClipped || !isClipped(i));
  const lumaAt = (i: number) =>
    Math.round(luma601(data[i] ?? 0, data[i + 1] ?? 0, data[i + 2] ?? 0));

  const bins = new Uint32Array(256);
  for (let i = 0; i < data.length; i += 4) if (counted(i)) bins[lumaAt(i)]!++;
  // The luma at or above which at least `share` of the counted pixels lie.
  const total = useClipped ? visible : unclipped;
  const wanted = Math.max(1, Math.ceil(total * Math.min(1, Math.max(0, share))));
  let cut = 255;
  for (let running = bins[255] ?? 0; cut > 0 && running < wanted;) {
    cut--;
    running += bins[cut] ?? 0;
  }
  let r = 0;
  let g = 0;
  let b = 0;
  let n = 0;
  for (let i = 0; i < data.length; i += 4) {
    if (!counted(i) || lumaAt(i) < cut) continue;
    r += SRGB_TO_LINEAR[data[i] ?? 0] ?? 0;
    g += SRGB_TO_LINEAR[data[i + 1] ?? 0] ?? 0;
    b += SRGB_TO_LINEAR[data[i + 2] ?? 0] ?? 0;
    n++;
  }
  return [r / n, g / n, b / n];
}

/** A `#rrggbb` colour as linear light. */
export function hexToLinear(color: string): LinearRgb {
  const match = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(color.trim());
  if (!match) throw new ToolError(s.badColor(color));
  const byte = (hex: string | undefined) => SRGB_TO_LINEAR[parseInt(hex ?? '0', 16)] ?? 0;
  return [byte(match[1]), byte(match[2]), byte(match[3])];
}

/**
 * Gains that make `reference` neutral while keeping its luminance: each channel is scaled to the
 * reference's Rec. 709 luminance. `strength` (0 to 1) moves them from no change (all 1) towards the
 * full correction, evenly in log terms. Gains stay within `MIN_GAIN` to `MAX_GAIN`; a black
 * reference gives no change.
 */
export function gainsFor(reference: LinearRgb, strength = 1): Gains {
  const target = luminance(reference);
  const amount = Math.min(1, Math.max(0, Number.isFinite(strength) ? strength : 1));
  const one = (channel: number) => {
    if (target <= 0) return 1;
    const ratio = channel > 0 ? target / channel : MAX_GAIN;
    // The luminance weights sum to 1 only to within rounding: a neutral reference stays exact.
    const full = Math.abs(ratio - 1) < 1e-9 ? 1 : ratio;
    const limited = Math.min(MAX_GAIN, Math.max(MIN_GAIN, full));
    return Math.pow(limited, amount);
  };
  return [one(reference[0]), one(reference[1]), one(reference[2])];
}

/**
 * Gains from a colour the person says should be neutral (a grey card, a white wall). Throws when a
 * channel of it is too dark to measure a cast from.
 */
export function neutralGains(color: string, strength = 1): Gains {
  const reference = hexToLinear(color);
  // Under about 3 % of full scale in a channel, rounding alone swings the gain by a lot.
  if (reference.some((channel) => channel < SRGB_TO_LINEAR[8]!)) {
    throw new ToolError(s.neutralTooDark);
  }
  return gainsFor(reference, strength);
}

/** The table that multiplies one channel by `gain` in linear light. */
export function gainLut(gain: number): Lut {
  const lut = new Uint8Array(256);
  for (let v = 0; v < 256; v++) lut[v] = linearToByte((SRGB_TO_LINEAR[v] ?? 0) * gain);
  return lut;
}

export function gainLuts(gains: Gains): ChannelLuts {
  return { red: gainLut(gains[0]), green: gainLut(gains[1]), blue: gainLut(gains[2]) };
}

export type Balance =
  | { method: 'gray-world'; strength: number }
  | { method: 'white-patch'; strength: number }
  | { method: 'neutral'; color: string; strength: number };

/** The gains a balance setting gives for these pixels. */
export function balanceGains(pixels: Pixels, balance: Balance): Gains {
  const strength = balance.strength;
  switch (balance.method) {
    case 'gray-world':
      return gainsFor(grayWorldReference(pixels), strength);
    case 'white-patch':
      return gainsFor(whitePatchReference(pixels), strength);
    case 'neutral':
      return neutralGains(balance.color, strength);
  }
}

/** New pixels with the colour cast corrected, and the gains used. Alpha is kept. */
export function whiteBalance(pixels: Pixels, balance: Balance): { pixels: Pixels; gains: Gains } {
  const gains = balanceGains(pixels, balance);
  return { pixels: applyLuts(pixels, gainLuts(gains)), gains };
}
