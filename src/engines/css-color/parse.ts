import { parse, type Color } from 'culori/fn';
import { rgb as toRgb } from 'culori/css';
import { ToolError } from '@/lib/errors';
import { fromOklch, toOklchParts } from './oklch';
import type { Srgba } from './srgb';
import { s } from './strings';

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
  const rgb = toRgb(filled);
  const outside = [rgb.r, rgb.g, rgb.b].some((v) => !(v >= -1e-6 && v <= 1 + 1e-6));
  if (outside && filled.mode !== 'rgb' && filled.mode !== 'hsl' && filled.mode !== 'hwb') {
    const { l, c, h } = toOklchParts({
      r: Number.isFinite(rgb.r) ? rgb.r : 0,
      g: Number.isFinite(rgb.g) ? rgb.g : 0,
      b: Number.isFinite(rgb.b) ? rgb.b : 0,
    });
    const fitted = fromOklch(l, c, h);
    return { r: fitted.r, g: fitted.g, b: fitted.b, alpha };
  }
  return {
    r: clamp01(Number.isFinite(rgb.r) ? rgb.r : 0),
    g: clamp01(Number.isFinite(rgb.g) ? rgb.g : 0),
    b: clamp01(Number.isFinite(rgb.b) ? rgb.b : 0),
    alpha,
  };
}
