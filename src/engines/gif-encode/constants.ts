/**
 * Pure constants and types for the GIF encode engine, separated from the encoder
 * implementation so UI pages that only read limits do not pull the encoder chunk.
 */

export type Dither = 'none' | 'floyd-steinberg' | 'ordered';
export type PaletteMode = 'per-frame' | 'shared';
export type Palette = number[][];

/** One frame: opaque RGBA pixels, `width × height × 4` bytes, and how long it shows. */
export type GifFrame = { rgba: Uint8Array | Uint8ClampedArray; delayMs: number };

export type GifOptions = {
  width: number;
  height: number;
  /** 2 to 256. */
  colors: number;
  dither: Dither;
  palette: PaletteMode;
  /** How many times the animation plays: 0 for forever, 1 for once. */
  plays: number;
};

export type GifHooks = {
  signal?: AbortSignal;
  /** Called after each frame with the share done, 0 to 1. */
  onProgress?: (fraction: number) => void;
};

export const MAX_GIF_SIDE = 4096;
export const MAX_GIF_FRAMES = 1000;
/** Shorter delays are shown as 100 ms by most browsers, which surprises everyone. */
export const MIN_DELAY_MS = 20;
/** The format stores delays in hundredths of a second in 16 bits. */
export const MAX_DELAY_MS = 655_350;
/** The format stores the repeat count in 16 bits. */
export const MAX_PLAYS = 65_536;
