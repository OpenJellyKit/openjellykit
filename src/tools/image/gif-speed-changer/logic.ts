import { composeGif, readGif, shownDelayMs, type GifFile } from '@/engines/gif-decode';
import { ditherToPalette, MAX_DELAY_MS, MIN_DELAY_MS, type Palette } from '@/engines/gif-encode';
import { ToolError } from '@/lib/errors';
import { withSuffix } from '@/lib/files';
import type { Readout, ReadoutRow } from '@/lib/readout';
import { code } from '@/lib/strings';
import { MAX_SPEED, MIN_SPEED, type Options } from './options';
import { s } from './strings';

/** Frames read from one GIF. Beyond this the file is refused rather than cut short. */
export const MAX_FRAMES = 5000;
/** Reordering keeps one byte per pixel of every frame: frames × width × height stays under this. */
export const REBUILD_BUDGET = 150_000_000;
/** The longest delay the format stores: a 16-bit count of hundredths of a second. */
export const MAX_DELAY_CS = MAX_DELAY_MS / 10;
/** Browsers play a shorter delay (including none) as 100 ms. */
export const MIN_SHOWN_CS = MIN_DELAY_MS / 10;

export type Order = Options['order'];

/** Reads a GIF and refuses, in words, one this tool cannot or should not change. */
export function openGif(bytes: Uint8Array): GifFile {
  const gif = readGif(bytes, { maxFrames: MAX_FRAMES });
  if (gif.capped) throw new ToolError(s.tooManyFrames(MAX_FRAMES));
  if (gif.truncated) throw new ToolError(s.damaged(gif.frames.length));
  if (gif.frames.length < 2) throw new ToolError(s.oneFrame);
  return gif;
}

/** The source frame shown at each position of the new animation. */
export function frameOrder(count: number, order: Order): number[] {
  const forward = Array.from({ length: count }, (_, index) => index);
  if (order === 'reverse') return forward.reverse();
  if (order === 'pingpong') {
    // Back down without repeating either end, so the loop has no stutter.
    const back: number[] = [];
    for (let index = count - 2; index >= 1; index -= 1) back.push(index);
    return [...forward, ...back];
  }
  return forward;
}

export type DelayPlan = {
  /** Source frame at each position. */
  order: number[];
  /** New delay at each position, in hundredths of a second as the file stores it. */
  delaysCs: number[];
  /** Positions whose delay is not exactly the speed asked for, because of hundredths. */
  rounded: number;
  /** Largest such difference, in milliseconds. */
  worstRoundingMs: number;
  /** Positions raised to 20 ms by the option. */
  held: number;
  /** Positions left under 20 ms, which browsers show for 100 ms. */
  tooFast: number;
  /** Positions held at the longest delay a GIF stores. */
  atCeiling: number;
  /** Source frames under 20 ms, read as the 100 ms browsers show. */
  shortInput: number;
  /** Sum of the delays written. */
  storedMs: number;
  /** One play as browsers show it. */
  shownMs: number;
  /** Frames a second over one play, as shown. */
  fps: number;
};

/**
 * The new delays. Each frame starts from the delay browsers really show (under 20 ms counts as
 * 100 ms), is divided by the speed, and is rounded to the hundredths of a second GIF stores.
 */
export function planDelays(storedMs: readonly number[], options: Options): DelayPlan {
  const { speed } = options;
  if (!Number.isFinite(speed) || speed < MIN_SPEED || speed > MAX_SPEED) {
    throw new ToolError(s.speedRange(MIN_SPEED, MAX_SPEED));
  }
  const order = frameOrder(storedMs.length, options.order);
  let rounded = 0;
  let worstRoundingMs = 0;
  let held = 0;
  let tooFast = 0;
  let atCeiling = 0;
  const delaysCs = order.map((source) => {
    const base = shownDelayMs(storedMs[source] ?? 0);
    const exactCs = (base * 10) / speed;
    let cs = Math.round(exactCs);
    const off = Math.abs(cs - exactCs) * 10;
    if (off > 1e-6) {
      rounded += 1;
      worstRoundingMs = Math.max(worstRoundingMs, off);
    }
    if (cs > MAX_DELAY_CS) {
      cs = MAX_DELAY_CS;
      atCeiling += 1;
    } else if (cs < MIN_SHOWN_CS) {
      if (options.holdMinimum) {
        cs = MIN_SHOWN_CS;
        held += 1;
      } else {
        // 0 would read as "no delay given"; both show for 100 ms, 1 keeps the intent visible.
        cs = Math.max(1, cs);
        tooFast += 1;
      }
    }
    return cs;
  });
  const shortInput = storedMs.filter((ms) => shownDelayMs(ms) !== ms).length;
  const storedTotal = delaysCs.reduce((sum, cs) => sum + cs * 10, 0);
  const shownMs = delaysCs.reduce((sum, cs) => sum + shownDelayMs(cs * 10), 0);
  return {
    order,
    delaysCs,
    rounded,
    worstRoundingMs: Math.round(worstRoundingMs * 1000) / 1000,
    held,
    tooFast,
    atCeiling,
    shortInput,
    storedMs: storedTotal,
    shownMs,
    fps: shownMs > 0 ? (delaysCs.length * 1000) / shownMs : 0,
  };
}

/** The distinct delays, most frequent first: `{ ms, count }`. */
export function delayGroups(delaysMs: readonly number[]): { ms: number; count: number }[] {
  const counts = new Map<number, number>();
  for (const ms of delaysMs) counts.set(ms, (counts.get(ms) ?? 0) + 1);
  return [...counts.entries()]
    .map(([ms, count]) => ({ ms, count }))
    .sort((a, b) => b.count - a.count || a.ms - b.ms);
}

function delayText(delaysMs: readonly number[]): string {
  const groups = delayGroups(delaysMs);
  const shown = groups.slice(0, 4).map((group) => s.delayCount(group.ms, group.count));
  if (groups.length > 4) shown.push(s.moreDelays(groups.length - 4));
  return shown.join(', ');
}

/** The original's figures, as browsers play it. */
export function describeGif(gif: GifFile): Readout {
  const stored = gif.frames.map((frame) => frame.delayMs);
  const shownMs = stored.reduce((sum, ms) => sum + shownDelayMs(ms), 0);
  const rows: ReadoutRow[] = [{ label: s.delays, value: delayText(stored) }];
  return {
    sections: [
      {
        kind: 'stats',
        stats: [
          { label: s.length, value: s.seconds(shownMs / 1000) },
          { label: s.frames, value: String(gif.frames.length) },
          { label: s.frameRate, value: s.fps((gif.frames.length * 1000) / shownMs) },
        ],
      },
      { kind: 'rows', rows },
    ],
  };
}

/** What the new GIF will be, with every caveat that applies to it. */
export function describePlan(plan: DelayPlan): Readout {
  const notes: Readout['sections'] = [];
  const note = (tone: 'info' | 'warn', text: string) => notes.push({ kind: 'note', tone, text });
  note('info', plan.order.every((source, index) => source === index) ? s.untouched : s.rebuilt);
  if (plan.shortInput > 0) note('info', s.shortInput(plan.shortInput));
  if (plan.rounded > 0) note('info', s.rounded(plan.rounded, plan.worstRoundingMs));
  if (plan.held > 0) note('info', s.held(plan.held));
  if (plan.tooFast > 0) note('warn', s.tooFast(plan.tooFast));
  if (plan.atCeiling > 0) note('warn', s.longest(plan.atCeiling));
  return {
    summary: {
      tone: plan.tooFast > 0 ? 'warn' : 'ok',
      text: s.summaryOk(plan.shownMs / 1000, plan.fps),
    },
    sections: [
      {
        kind: 'stats',
        stats: [
          { label: s.length, value: s.seconds(plan.shownMs / 1000) },
          { label: s.frames, value: String(plan.delaysCs.length) },
          { label: s.frameRate, value: s.fps(plan.fps) },
        ],
      },
      {
        kind: 'rows',
        rows: [{ label: s.delays, value: delayText(plan.delaysCs.map((cs) => cs * 10)) }],
      },
      ...notes,
    ],
  };
}

export function outputName(inputName: string, speed: number, order: Order): string {
  const suffix = order === 'forward' ? code`-${speed}pct` : code`-${order}-${speed}pct`;
  return withSuffix(inputName.replace(/\.gif$/i, '') + '.gif', suffix);
}

/**
 * Where each frame's timing lives: the Graphic Control Extension that times it (the last one
 * before its image, or null), the offsets of that extension's two delay bytes (null when it is too
 * short to hold them), its flags and transparent index as `readGif` reads them, and the image.
 */
type FrameSite = {
  control: number | null;
  delay: readonly [number, number] | null;
  flags: number;
  transparentIndex: number;
  image: number;
};

/** Steps over data sub-blocks from `at`; the offset after the terminator, or -1 if cut off. */
function skipBlocks(bytes: Uint8Array, at: number): number {
  let position = at;
  for (;;) {
    const size = bytes[position];
    if (size === undefined) return -1;
    position += 1 + size;
    if (size === 0) return position;
  }
}

/** Offsets of the first `count` data bytes of the sub-blocks from `at`, as if they were joined. */
function dataOffsets(bytes: Uint8Array, at: number, count: number): number[] {
  const offsets: number[] = [];
  let position = at;
  while (offsets.length < count) {
    const size = bytes[position];
    if (!size) break;
    for (let i = 1; i <= size && offsets.length < count; i += 1) {
      if (position + i < bytes.length) offsets.push(position + i);
    }
    position += 1 + size;
  }
  return offsets;
}

/**
 * Finds every frame's control extension and image descriptor by walking the blocks, without
 * decoding anything. It reads control extensions as `readGif` does (the last one before an image
 * counts, whatever its declared length, its sub-blocks joined), so the delays written are the ones
 * the engine, and this page, read back.
 */
export function frameSites(bytes: Uint8Array): FrameSite[] {
  const sites: FrameSite[] = [];
  const screenPacked = bytes[10] ?? 0;
  let at = 13 + (screenPacked & 0x80 ? 3 * (1 << ((screenPacked & 7) + 1)) : 0);
  let control: Omit<FrameSite, 'image'> | null = null;
  while (at < bytes.length) {
    const introducer = bytes[at];
    if (introducer === 0x21) {
      if (bytes[at + 1] === 0xf9) {
        const [flagsAt, lowAt, highAt, transparentAt] = dataOffsets(bytes, at + 2, 4);
        control = {
          control: at,
          delay: lowAt !== undefined && highAt !== undefined ? [lowAt, highAt] : null,
          flags: flagsAt === undefined ? 0 : (bytes[flagsAt] ?? 0),
          transparentIndex: transparentAt === undefined ? 0 : (bytes[transparentAt] ?? 0),
        };
      }
      at = skipBlocks(bytes, at + 2);
    } else if (introducer === 0x2c) {
      sites.push({
        ...(control ?? { control: null, delay: null, flags: 0, transparentIndex: 0 }),
        image: at,
      });
      control = null;
      const packed = bytes[at + 9] ?? 0;
      at += 10 + (packed & 0x80 ? 3 * (1 << ((packed & 7) + 1)) : 0) + 1;
      at = skipBlocks(bytes, at);
    } else {
      break;
    }
    if (at < 0) break;
  }
  return sites;
}

/**
 * The same GIF with new delays and nothing else changed: every other byte is copied as it was.
 * A frame whose control extension cannot hold a delay (none at all, or one cut too short) gets a
 * new one just before its image, carrying the flags and transparent index that were read before,
 * so disposal and transparency stay what they were.
 */
export function retimeGif(bytes: Uint8Array, delaysCs: readonly number[]): Uint8Array {
  const sites = frameSites(bytes);
  if (sites.length !== delaysCs.length) {
    throw new Error(`Found ${sites.length} frames for ${delaysCs.length} delays`);
  }
  const inserts = sites.filter((site) => site.delay === null).length;
  const out = new Uint8Array(bytes.length + inserts * 8);
  let read = 0;
  let write = 0;
  sites.forEach((site, index) => {
    const cs = delaysCs[index] ?? 0;
    if (site.delay !== null) return;
    out.set(bytes.subarray(read, site.image), write);
    write += site.image - read;
    out.set([0x21, 0xf9, 4, site.flags, cs & 0xff, cs >> 8, site.transparentIndex, 0], write);
    write += 8;
    read = site.image;
  });
  out.set(bytes.subarray(read), write);
  // Every frame now has delay bytes; find them in the output and write the new delays there.
  const moved = frameSites(out);
  moved.forEach((site, index) => {
    const cs = delaysCs[index] ?? 0;
    if (site.delay === null) return;
    out[site.delay[0]] = cs & 0xff;
    out[site.delay[1]] = cs >> 8;
  });
  // Control extensions belong to GIF89a; an 87a file that gained one says so.
  if (inserts > 0) out.set([0x38, 0x39, 0x61], 3);
  return out;
}

export type IndexedFrame = {
  indices: Uint8Array;
  palette: Palette;
  transparentIndex: number | null;
};

type Quantize = (rgba: Uint8Array, colors: number) => Palette;

/**
 * One whole picture as palette indices. Its own colours exactly when there are few enough
 * (transparency takes one entry), otherwise the closest 255 or 256 from `quantize`.
 */
export function indexFrame(
  rgba: Uint8Array | Uint8ClampedArray,
  width: number,
  height: number,
  quantize: Quantize,
): IndexedFrame {
  const pixels = width * height;
  const indices = new Uint8Array(pixels);
  const lookup = new Map<number, number>();
  const palette: Palette = [];
  let transparent = false;
  let exact = true;
  for (let p = 0; p < pixels; p += 1) {
    if ((rgba[p * 4 + 3] ?? 0) < 128) {
      transparent = true;
      continue;
    }
    const key = ((rgba[p * 4] ?? 0) << 16) | ((rgba[p * 4 + 1] ?? 0) << 8) | (rgba[p * 4 + 2] ?? 0);
    let index = lookup.get(key);
    if (index === undefined) {
      index = palette.length;
      if (index >= 256) {
        exact = false;
        break;
      }
      lookup.set(key, index);
      palette.push([key >> 16, (key >> 8) & 0xff, key & 0xff]);
    }
    indices[p] = index;
  }
  if (exact && transparent && palette.length >= 256) exact = false;
  if (exact) {
    if (!transparent) return { indices, palette, transparentIndex: null };
    const transparentIndex = palette.length;
    palette.push([0, 0, 0]);
    for (let p = 0; p < pixels; p += 1) {
      if ((rgba[p * 4 + 3] ?? 0) < 128) indices[p] = transparentIndex;
    }
    return { indices, palette, transparentIndex };
  }
  // Too many colours: choose them from the opaque pixels only.
  // A typed buffer, not an array of numbers: a 4096 × 4096 frame would be 67 million of them.
  transparent = false;
  const opaque = new Uint8Array(pixels * 4);
  let kept = 0;
  for (let p = 0; p < pixels; p += 1) {
    if ((rgba[p * 4 + 3] ?? 0) < 128) {
      transparent = true;
      continue;
    }
    opaque[kept] = rgba[p * 4] ?? 0;
    opaque[kept + 1] = rgba[p * 4 + 1] ?? 0;
    opaque[kept + 2] = rgba[p * 4 + 2] ?? 0;
    opaque[kept + 3] = 255;
    kept += 4;
  }
  // gifenc's quantiser reads the whole buffer 32 bits at a time, so it gets one of exactly this size.
  const chosen = quantize(
    kept === opaque.length ? opaque : opaque.slice(0, kept),
    transparent ? 255 : 256,
  );
  const mapped = ditherToPalette(rgba, width, height, chosen, 'none');
  if (!transparent) return { indices: mapped, palette: chosen, transparentIndex: null };
  const transparentIndex = chosen.length;
  for (let p = 0; p < pixels; p += 1) {
    if ((rgba[p * 4 + 3] ?? 0) < 128) mapped[p] = transparentIndex;
  }
  return { indices: mapped, palette: [...chosen, [0, 0, 0]], transparentIndex };
}

export type RebuildHooks = {
  onProgress?: (done: number, total: number) => void;
  signal?: AbortSignal;
};

/** Refuses, before any decoding, a GIF whose frames would take too much memory to hold. */
export function checkRebuild(gif: Pick<GifFile, 'frames' | 'width' | 'height'>): void {
  if (gif.frames.length * gif.width * gif.height > REBUILD_BUDGET) {
    throw new ToolError(s.tooBigToRebuild(gif.frames.length, gif.width, gif.height));
  }
}

/**
 * A new GIF with the frames in `order`, each as the whole picture a viewer saw at that moment,
 * with the given delays and the original's loop count.
 */
export async function rebuildGif(
  bytes: Uint8Array,
  order: readonly number[],
  delaysCs: readonly number[],
  hooks: RebuildHooks = {},
): Promise<Uint8Array> {
  const gif = openGif(bytes);
  checkRebuild(gif);
  const { GIFEncoder, quantize } = await import('gifenc');
  hooks.signal?.throwIfAborted();
  const { width, height } = gif;
  const total = gif.frames.length + order.length;
  const frames: IndexedFrame[] = [];
  for (const composed of composeGif(gif)) {
    frames.push(indexFrame(composed.rgba, width, height, (rgba, colors) => quantize(rgba, colors)));
    hooks.onProgress?.(frames.length, total);
    hooks.signal?.throwIfAborted();
  }
  const encoder = GIFEncoder();
  order.forEach((source, position) => {
    const frame = frames[source];
    if (!frame) return;
    encoder.writeFrame(frame.indices, width, height, {
      palette: frame.palette,
      delay: (delaysCs[position] ?? 0) * 10,
      repeat: gif.loopCount ?? -1,
      transparent: frame.transparentIndex !== null,
      transparentIndex: frame.transparentIndex ?? 0,
      // Every frame is a whole picture, so clear it before the next: its see-through parts must
      // not show the frame before.
      dispose: 2,
    });
    hooks.onProgress?.(frames.length + position + 1, total);
  });
  hooks.signal?.throwIfAborted();
  encoder.finish();
  return encoder.bytes();
}

/** The new GIF for these options: retimed in place when the order is kept, rebuilt otherwise. */
export async function changeSpeed(
  bytes: Uint8Array,
  options: Options,
  hooks: RebuildHooks = {},
): Promise<Uint8Array> {
  const gif = openGif(bytes);
  const plan = planDelays(
    gif.frames.map((frame) => frame.delayMs),
    options,
  );
  if (options.order === 'forward') return retimeGif(bytes, plan.delaysCs);
  return rebuildGif(bytes, plan.order, plan.delaysCs, hooks);
}
