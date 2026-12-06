/**
 * CSS color engine: reads a CSS color into sRGB and measures it.
 *
 * Used by the contrast checker, the palette generator and the color blindness
 * simulator, which all take colors typed as CSS and need them as displayable
 * sRGB with WCAG 2 luminance and contrast. Built on culori, which is small and
 * synchronous.
 *
 * culori's main entry registers some thirty color spaces at load, a dozen of
 * which (HSI, Jab, ITP, LUV, Okhsl, XYB, YIQ…) no CSS color can be written in,
 * and it was about 15 KB gzip on every page that uses this engine. `culori/css`
 * registers only the spaces of CSS Color 4, which is what this engine reads;
 * the functions come from `culori/fn`, which registers nothing.
 */
import { clampChroma, formatHex, parse, type Color } from 'culori/fn';
import { oklch as toOklch, rgb as toRgb } from 'culori/css';
import { ToolError } from '@/lib/errors';
import { s } from './strings';

/** An sRGB color with channels and alpha from 0 to 1. */
export type Srgba = { r: number; g: number; b: number; alpha: number };
export type Srgb = { r: number; g: number; b: number };

const clamp01 = (value: number) => (value > 0 ? (value < 1 ? value : 1) : 0);

/** Longer than any real CSS color, short enough that parsing it is instant. */
const MAX_LENGTH = 200;

/**
 * Parses any CSS color culori knows (hex, names, rgb(), hsl(), hwb(), lab(),
 * lch(), oklab(), oklch(), color()) and also bare hex digits. A color outside
 * sRGB is brought inside by lowering its OKLCH chroma, which keeps lightness
 * and hue. Throws a ToolError for empty or unreadable input.
 */
export function parseCssColor(input: string): Srgba {
  const text = input.trim();
  if (!text) throw new ToolError(s.empty);
  if (text.length > MAX_LENGTH) throw new ToolError(s.tooLong);
  const parsed: Color | undefined =
    parse(text) ?? (/^[0-9a-f]{3,8}$/i.test(text) ? parse(`#${text}`) : undefined);
  if (!parsed) throw new ToolError(s.notAColor(text), { detail: s.examples });
  // culori leaves `none` channels undefined; CSS reads them as 0.
  const filled = { ...parsed } as Color & Record<string, unknown>;
  for (const key of Object.keys(filled)) {
    if (filled[key] === undefined) filled[key] = 0;
  }
  if (/\/\s*none\s*\)$/i.test(text)) filled.alpha = 0;
  const alpha = clamp01(typeof filled.alpha === 'number' ? filled.alpha : 1);
  let rgb = toRgb(filled);
  const outside = [rgb.r, rgb.g, rgb.b].some((v) => !(v >= -1e-6 && v <= 1 + 1e-6));
  if (outside && filled.mode !== 'rgb' && filled.mode !== 'hsl' && filled.mode !== 'hwb') {
    rgb = toRgb(clampChroma(filled, 'oklch'));
  }
  return {
    r: clamp01(Number.isFinite(rgb.r) ? rgb.r : 0),
    g: clamp01(Number.isFinite(rgb.g) ? rgb.g : 0),
    b: clamp01(Number.isFinite(rgb.b) ? rgb.b : 0),
    alpha,
  };
}

/** Lower-case `#rrggbb`, alpha dropped. */
export function toHex(color: Srgb): string {
  return formatHex({ mode: 'rgb', r: clamp01(color.r), g: clamp01(color.g), b: clamp01(color.b) });
}

/** Lays a translucent color over an opaque backdrop, as a browser paints it in sRGB. */
export function composite(top: Srgba, backdrop: Srgb): Srgb {
  const a = top.alpha;
  return {
    r: top.r * a + backdrop.r * (1 - a),
    g: top.g * a + backdrop.g * (1 - a),
    b: top.b * a + backdrop.b * (1 - a),
  };
}

const linear = (channel: number) =>
  channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;

/** WCAG 2 relative luminance, 0 (black) to 1 (white). */
export function relativeLuminance(color: Srgb): number {
  return 0.2126 * linear(color.r) + 0.7152 * linear(color.g) + 0.0722 * linear(color.b);
}

/** WCAG 2 contrast ratio, 1 to 21, in either order. */
export function contrastRatio(a: Srgb, b: Srgb): number {
  const la = relativeLuminance(a);
  const lb = relativeLuminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

/** Black or white, whichever reads better on `background`. */
export function readableOn(background: Srgb): '#000000' | '#ffffff' {
  const black = contrastRatio(background, { r: 0, g: 0, b: 0 });
  const white = contrastRatio(background, { r: 1, g: 1, b: 1 });
  return black >= white ? '#000000' : '#ffffff';
}

/** OKLCH lightness (0..1), chroma and hue (degrees, 0 when there is none). */
export function toOklchParts(color: Srgb): { l: number; c: number; h: number } {
  const value = toOklch({ mode: 'rgb', ...color });
  return { l: value.l ?? 0, c: value.c ?? 0, h: value.h ?? 0 };
}

/**
 * The displayable sRGB color nearest to an OKLCH color: chroma is lowered
 * until it fits, keeping lightness and hue.
 */
export function fromOklch(l: number, c: number, h: number): Srgb {
  const fitted = toRgb(
    clampChroma(
      { mode: 'oklch', l: clamp01(l), c: Math.max(0, c), h: ((h % 360) + 360) % 360 },
      'oklch',
    ),
  );
  return { r: clamp01(fitted.r), g: clamp01(fitted.g), b: clamp01(fitted.b) };
}
