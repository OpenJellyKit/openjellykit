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
import type { parseCssColor as ParseCssColor } from './parse';

export { fromOklch, fromOklchUnit, parseOklchCssColor, toOklchParts } from './oklch';
export { parseCssColor } from './parse';
export {
  composite,
  contrastRatio,
  couldBeExtendedCssColor,
  parseBasicCssColor,
  parseHexColor,
  readableOn,
  relativeLuminance,
  toHex,
  type Srgb,
  type Srgba,
} from './srgb';
export { s as colorStrings } from './strings';

export async function loadParseCssColor(): Promise<typeof ParseCssColor> {
  return (await import('./parse')).parseCssColor;
}
