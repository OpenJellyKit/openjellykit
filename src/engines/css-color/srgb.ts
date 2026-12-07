/** An sRGB color with channels and alpha from 0 to 1. */
export type Srgba = { r: number; g: number; b: number; alpha: number };
export type Srgb = { r: number; g: number; b: number };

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
