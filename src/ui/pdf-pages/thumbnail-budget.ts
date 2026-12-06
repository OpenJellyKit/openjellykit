/**
 * How large a thumbnail may be drawn, and how many may be kept. A canvas
 * costs four bytes a pixel whatever is on it, and a phone gives a page only a
 * few hundred megabytes of them before it starts handing back blank ones.
 *
 * No DOM here, so the arithmetic can be tested.
 */

/** No thumbnail is drawn sharper than this, however dense the screen. */
export const MAX_PIXEL_RATIO = 3;
/** The most pixels one thumbnail may have. */
export const MAX_THUMBNAIL_PIXELS = 640_000;

const BYTES_PER_PIXEL = 4;
const MIB = 1024 * 1024;

/** What all thumbnails together may hold: less where the screen is a phone's or a tablet's. */
export function memoryCeiling(coarsePointer: boolean): number {
  return (coarsePointer ? 64 : 160) * MIB;
}

export type ThumbnailSize = {
  /** Canvas pixels. */
  width: number;
  height: number;
  /** The scale to draw the page at: canvas pixels per PDF point. */
  scale: number;
};

/**
 * The canvas for a page of `page` points shown inside a box of `box` CSS
 * pixels: the page is fitted into the box, then drawn at the screen's pixel
 * ratio, held to MAX_PIXEL_RATIO and to `maxPixels` in all. Sizes that make no
 * sense (zero, negative, not a number) give a one-pixel canvas instead of
 * throwing: a thumbnail is never worth an error.
 */
export function thumbnailSize(
  page: { width: number; height: number },
  box: { width: number; height: number },
  pixelRatio: number,
  maxPixels = MAX_THUMBNAIL_PIXELS,
): ThumbnailSize {
  const sane = [page.width, page.height, box.width, box.height].every(
    (value) => Number.isFinite(value) && value > 0,
  );
  if (!sane) return { width: 1, height: 1, scale: 1 };
  const ratio = Math.min(
    MAX_PIXEL_RATIO,
    Math.max(1, Number.isFinite(pixelRatio) ? pixelRatio : 1),
  );
  let scale = Math.min(box.width / page.width, box.height / page.height) * ratio;
  const pixels = page.width * scale * page.height * scale;
  if (pixels > maxPixels) scale *= Math.sqrt(maxPixels / pixels);
  return {
    // The nudge keeps 149.99999999999997 from becoming 149.
    width: Math.max(1, Math.floor(page.width * scale + 1e-6)),
    height: Math.max(1, Math.floor(page.height * scale + 1e-6)),
    scale,
  };
}

export function canvasBytes(width: number, height: number): number {
  return Math.max(0, width) * Math.max(0, height) * BYTES_PER_PIXEL;
}

export type Ledger<K> = {
  /** Records that `key` now holds `bytes`, and that it was just used. */
  hold(key: K, bytes: number): void;
  release(key: K): void;
  /** Marks a key as just used, so it is the last to go. */
  touch(key: K): void;
  /**
   * The keys to let go of to get back under the ceiling: least recently used
   * first, never one that `keep` protects. Empty when under the ceiling, or
   * when everything left is protected.
   */
  overflow(keep: (key: K) => boolean): K[];
  readonly bytes: number;
  readonly count: number;
};

/** Keeps count of what the thumbnails hold, against a ceiling in bytes. */
export function createLedger<K>(ceiling: number): Ledger<K> {
  // A Map iterates in insertion order, which is kept as least recently used first.
  const held = new Map<K, number>();
  let total = 0;
  return {
    hold(key, bytes) {
      total -= held.get(key) ?? 0;
      held.delete(key);
      const size = Number.isFinite(bytes) && bytes > 0 ? bytes : 0;
      held.set(key, size);
      total += size;
    },
    release(key) {
      total -= held.get(key) ?? 0;
      held.delete(key);
    },
    touch(key) {
      const bytes = held.get(key);
      if (bytes === undefined) return;
      held.delete(key);
      held.set(key, bytes);
    },
    overflow(keep) {
      const out: K[] = [];
      let after = total;
      for (const [key, bytes] of held) {
        if (after <= ceiling) break;
        if (keep(key)) continue;
        out.push(key);
        after -= bytes;
      }
      return out;
    },
    get bytes() {
      return total;
    },
    get count() {
      return held.size;
    },
  };
}
