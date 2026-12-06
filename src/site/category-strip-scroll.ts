/** Scroll-centering math for the category strip (see CategoryNav). Pure and strings-free. */

/**
 * How long the strip waits before sliding to the section just moved to: the
 * page's cross-fade (`--motion-short`) and a breath, because one thing moves
 * at a time. A test holds it to the token.
 */
export const STRIP_SETTLE_MS = 220;

/**
 * Where to scroll a strip so a chip sits in its middle, clamped to what the strip can scroll.
 * `left` values are viewport positions, as getBoundingClientRect gives them.
 */
export function centredScroll(
  strip: { left: number; width: number; scrollLeft: number; scrollWidth: number },
  chip: { left: number; width: number },
): number {
  const wanted = strip.scrollLeft + chip.left + chip.width / 2 - (strip.left + strip.width / 2);
  return Math.max(0, Math.min(strip.scrollWidth - strip.width, Math.round(wanted)));
}
