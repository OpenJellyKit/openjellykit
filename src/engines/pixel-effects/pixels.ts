/** Straight (not premultiplied) RGBA, four bytes a pixel, row by row: the layout of `ImageData`. */
export type Pixels = { data: Uint8ClampedArray<ArrayBuffer>; width: number; height: number };

/** Called with a fraction from 0 to 1 as work advances. */
export type Progress = (fraction: number) => void;

/** Rec. 601 luma: the brightness weights most image editors use for "grayscale". */
export const LUMA = [0.299, 0.587, 0.114] as const;

export function luma(r: number, g: number, b: number): number {
  return LUMA[0] * r + LUMA[1] * g + LUMA[2] * b;
}

export function blankLike(pixels: Pixels): Pixels {
  return {
    data: new Uint8ClampedArray(pixels.data.length),
    width: pixels.width,
    height: pixels.height,
  };
}

/** A number forced into a range; anything that is not a finite number becomes `fallback`. */
export function clampNumber(value: number, min: number, max: number, fallback = min): number {
  if (!Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, value));
}

/** Calls `progress` about a hundred times over `rows`, never more than once a row. */
export function rowTicker(rows: number, progress?: Progress): (row: number) => void {
  if (!progress || rows <= 0) return () => {};
  const every = Math.max(1, Math.floor(rows / 100));
  return (row) => {
    if (row % every === 0) progress(row / rows);
  };
}

/** Pixels composited over an opaque colour, for formats with no transparency (JPEG). */
export function flatten(pixels: Pixels, rgb: readonly [number, number, number]): Pixels {
  const out = blankLike(pixels);
  const src = pixels.data;
  const dst = out.data;
  for (let i = 0; i < src.length; i += 4) {
    const a = (src[i + 3] ?? 0) / 255;
    dst[i] = (src[i] ?? 0) * a + rgb[0] * (1 - a);
    dst[i + 1] = (src[i + 1] ?? 0) * a + rgb[1] * (1 - a);
    dst[i + 2] = (src[i + 2] ?? 0) * a + rgb[2] * (1 - a);
    dst[i + 3] = 255;
  }
  return out;
}
