/**
 * Most pixels an effect takes (40 MP, a 7,700 × 5,200 photo). The pixels, their result and the
 * working planes all sit in memory at once; past this a phone runs out.
 */
export const EFFECT_MAX_PIXELS = 40_000_000;

/** Quality for re-encoding JPEG, WebP and AVIF results: high, so the effect is what changes. */
export const EFFECT_QUALITY = 92;
