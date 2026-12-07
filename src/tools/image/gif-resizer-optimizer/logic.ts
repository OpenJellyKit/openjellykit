import {
  composeGif,
  frameIndices,
  readGif,
  shownDelayMs,
  shownDurationMs,
  type GifFile,
} from '@/engines/gif-decode';
import {
  encodeIndexedAnimation,
  MAX_DELAY_MS,
  MAX_GIF_FRAMES,
  MAX_GIF_SIDE,
  nearestFinder,
  type IndexedFrame,
  type Palette,
} from '@/engines/gif-encode';
import { fitRect, type AlignX, type AlignY, type Rect } from '@/engines/image-layout';
import { scaleKeepingRatio } from '@/engines/pixel-geometry';
import { ToolError } from '@/lib/errors';
import { baseName } from '@/lib/files';
import { formatBytes, formatChange } from '@/lib/format';
import type { Readout, ReadoutRow } from '@/lib/readout';
import { code } from '@/lib/strings';
import type { Options } from './options';
import { s } from './strings';

/** Frames past this many are not read. */
export const MAX_READ_FRAMES = 5000;
/**
 * Frames × width × height this tool rebuilds at most. Every frame is composed twice (once to
 * measure its colors, once to write it), and the frames written are kept until the file is.
 */
export const MAX_WORK_PIXELS = 100_000_000;
const MAX_KEEP_EVERY = 20;
/** Pixels sampled across all frames to choose one shared palette. */
const SAMPLE_PIXELS = 1_000_000;

export type Ending = 'complete' | 'unmarked' | 'cutShort';

export type SourceFacts = {
  width: number;
  height: number;
  frames: number;
  /** One play as browsers show it. */
  durationMs: number;
  plays: number;
  ending: Ending;
};

/** How a GIF ends: properly, without its end marker (or with junk after it), or cut short. */
export function endingOf(gif: GifFile): Ending {
  if (!gif.truncated) return 'complete';
  const last = gif.frames[gif.frames.length - 1];
  if (!last) return 'cutShort';
  try {
    return frameIndices(last).written >= last.width * last.height ? 'unmarked' : 'cutShort';
  } catch {
    return 'cutShort';
  }
}

/** Reads a GIF's structure (nothing is decompressed but, for a damaged file, its last frame). */
export function readSource(bytes: Uint8Array): { gif: GifFile; facts: SourceFacts } {
  const gif = readGif(bytes, { maxFrames: MAX_READ_FRAMES });
  if (gif.capped) throw new ToolError(s.tooManyInputFrames(MAX_READ_FRAMES));
  return {
    gif,
    facts: {
      width: gif.width,
      height: gif.height,
      frames: gif.frames.length,
      durationMs: shownDurationMs(gif),
      plays: gif.plays,
      ending: endingOf(gif),
    },
  };
}

export type Plan = {
  /** The part of the picture kept, in its pixels. */
  crop: Rect;
  /** The new picture's size. */
  width: number;
  height: number;
  keepEvery: number;
  colors: number;
  /** Frames the new GIF will have. */
  frames: number;
  /** A size larger than the (cropped) picture was asked for, and the picture was kept. */
  notEnlarged: boolean;
};

function whole(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, Math.round(Number.isFinite(value) ? value : min)));
}

const ALIGN: Record<Options['position'], [AlignX, AlignY]> = {
  center: ['center', 'middle'],
  start: ['left', 'top'],
  end: ['right', 'bottom'],
};

/** The rectangle the crop keeps in a `width × height` picture. Throws if it reaches outside. */
export function cropRect(width: number, height: number, options: Options): Rect {
  if (!options.crop) return { x: 0, y: 0, width, height };
  if (options.cropBy === 'ratio') {
    const [a = 1, b = 1] = options.ratio.split(':').map(Number);
    const [alignX, alignY] = ALIGN[options.position];
    return fitRect({ width: a, height: b }, { x: 0, y: 0, width, height }, alignX, alignY);
  }
  const x = whole(options.cropX, 0, MAX_PIXELS_SIDE);
  const y = whole(options.cropY, 0, MAX_PIXELS_SIDE);
  const w = options.cropWidth >= 1 ? whole(options.cropWidth, 1, MAX_PIXELS_SIDE) : width - x;
  const h = options.cropHeight >= 1 ? whole(options.cropHeight, 1, MAX_PIXELS_SIDE) : height - y;
  if (w < 1 || h < 1 || x + w > width || y + h > height) {
    throw new ToolError(s.cropOutside(width, height), { detail: s.cropOutsideDetail });
  }
  return { x, y, width: w, height: h };
}
const MAX_PIXELS_SIDE = 65_535;

/** The new size: the crop fitted inside the largest width and height (0: no limit), never larger. */
export function outputSize(
  crop: Rect,
  options: Pick<Options, 'width' | 'height'>,
): { width: number; height: number; notEnlarged: boolean } {
  const askW = whole(options.width, 0, MAX_PIXELS_SIDE);
  const askH = whole(options.height, 0, MAX_PIXELS_SIDE);
  const fitsW = askW === 0 || askW >= crop.width;
  const fitsH = askH === 0 || askH >= crop.height;
  if (fitsW && fitsH) {
    return {
      width: crop.width,
      height: crop.height,
      notEnlarged: askW > crop.width || askH > crop.height,
    };
  }
  const byWidth = askW > 0 && (askH === 0 || askW / crop.width <= askH / crop.height);
  const ratio = { a: crop.width, b: crop.height };
  const size = byWidth
    ? scaleKeepingRatio(ratio, 'width', askW)
    : scaleKeepingRatio(ratio, 'height', askH);
  return {
    width: Math.min(crop.width, Math.max(1, Math.round(size.width))),
    height: Math.min(crop.height, Math.max(1, Math.round(size.height))),
    notEnlarged: false,
  };
}

/**
 * Checks the work against the limits and works out the crop, the new size and how many frames
 * there will be. Cheap: run it before anything is decoded. Throws a `ToolError` in words.
 */
export function planWork(facts: SourceFacts, options: Options): Plan {
  const work = facts.frames * facts.width * facts.height;
  if (work > MAX_WORK_PIXELS) {
    throw new ToolError(s.tooMuchWork(facts.frames, facts.width, facts.height), {
      detail: s.tooMuchWorkDetail(MAX_WORK_PIXELS / 1e6),
    });
  }
  const keepEvery = whole(options.keepEvery, 1, MAX_KEEP_EVERY);
  const frames = Math.ceil(facts.frames / keepEvery);
  if (frames > MAX_GIF_FRAMES) {
    throw new ToolError(s.tooManyOutputFrames(frames, MAX_GIF_FRAMES), {
      detail: s.tooManyOutputFramesDetail,
    });
  }
  const crop = cropRect(facts.width, facts.height, options);
  const size = outputSize(crop, options);
  if (size.width > MAX_GIF_SIDE || size.height > MAX_GIF_SIDE) {
    throw new ToolError(s.tooWide(size.width, size.height, MAX_GIF_SIDE), {
      detail: s.tooWideDetail,
    });
  }
  return { crop, ...size, keepEvery, colors: whole(options.colors, 2, 256), frames };
}

export type FrameGroup = { first: number; delayMs: number };

/**
 * Which frames are kept: every `keepEvery`th, starting with the first. Each kept frame shows for
 * its own delay plus those of the frames dropped after it, as browsers show them (under 20 ms is
 * 100 ms), so one play lasts as long. A frame is kept anyway where adding it would pass the
 * longest delay a GIF can store.
 */
export function groupFrames(delaysMs: readonly number[], keepEvery: number): FrameGroup[] {
  const groups: FrameGroup[] = [];
  delaysMs.forEach((delay, index) => {
    const shown = shownDelayMs(delay);
    const last = groups[groups.length - 1];
    if (!last || index % keepEvery === 0 || last.delayMs + shown > MAX_DELAY_MS) {
      groups.push({ first: index, delayMs: shown });
    } else {
      last.delayMs += shown;
    }
  });
  return groups;
}

type Span = { first: number; weights: Float64Array };

/** For each of `target` cells, the `source` cells it covers and the share of each (summing to 1). */
function spans(source: number, target: number): Span[] {
  const scale = source / target;
  return Array.from({ length: target }, (_, out) => {
    const start = out * scale;
    const end = Math.min(source, (out + 1) * scale);
    const first = Math.floor(start);
    const last = Math.min(source - 1, Math.ceil(end) - 1);
    const weights = new Float64Array(last - first + 1);
    for (let i = first; i <= last; i += 1) {
      weights[i - first] = (Math.min(end, i + 1) - Math.max(start, i)) / scale;
    }
    return { first, weights };
  });
}

type Resampler = {
  xs: Span[];
  ys: Span[];
  /** Reusable intermediate buffer holding weighted (r, g, b, a) sums per (x, srcY). */
  mid: Float64Array;
};

function createResampler(crop: Rect, width: number, height: number): Resampler {
  return {
    xs: spans(crop.width, width),
    ys: spans(crop.height, height),
    mid: new Float64Array(width * crop.height * 4),
  };
}

function resampleFrameWith(
  rgba: Uint8ClampedArray,
  stride: number,
  crop: Rect,
  width: number,
  height: number,
  resampler: Resampler | null,
): Uint8ClampedArray {
  const out = new Uint8ClampedArray(width * height * 4);
  if (width === crop.width && height === crop.height) {
    for (let y = 0; y < height; y += 1) {
      const from = ((crop.y + y) * stride + crop.x) * 4;
      out.set(rgba.subarray(from, from + width * 4), y * width * 4);
    }
    return out;
  }
  const { xs, ys, mid } = resampler ?? createResampler(crop, width, height);

  // Pass 1 (horizontal): area-average each cropped source row into `width` columns.
  for (let srcY = 0; srcY < crop.height; srcY += 1) {
    const rowOrigin = (crop.y + srcY) * stride + crop.x;
    const midRow = srcY * width;
    for (let x = 0; x < width; x += 1) {
      const sx = xs[x];
      if (!sx) continue;
      let a = 0;
      let r = 0;
      let g = 0;
      let b = 0;
      const base = rowOrigin + sx.first;
      const weights = sx.weights;
      for (let i = 0; i < weights.length; i += 1) {
        const p = (base + i) * 4;
        if (rgba[p + 3] === 0) continue;
        const wx = weights[i] ?? 0;
        a += wx;
        r += wx * (rgba[p] ?? 0);
        g += wx * (rgba[p + 1] ?? 0);
        b += wx * (rgba[p + 2] ?? 0);
      }
      const dst = (midRow + x) * 4;
      mid[dst] = r;
      mid[dst + 1] = g;
      mid[dst + 2] = b;
      mid[dst + 3] = a;
    }
  }

  // Pass 2 (vertical): area-average intermediate rows into `height` output rows.
  for (let y = 0; y < height; y += 1) {
    const sy = ys[y];
    if (!sy) continue;
    const weights = sy.weights;
    const outRow = y * width;
    for (let x = 0; x < width; x += 1) {
      let a = 0;
      let r = 0;
      let g = 0;
      let b = 0;
      for (let j = 0; j < weights.length; j += 1) {
        const src = ((sy.first + j) * width + x) * 4;
        const ma = mid[src + 3] ?? 0;
        if (ma === 0) continue;
        const wy = weights[j] ?? 0;
        a += wy * ma;
        r += wy * (mid[src] ?? 0);
        g += wy * (mid[src + 1] ?? 0);
        b += wy * (mid[src + 2] ?? 0);
      }
      if (a < 0.5) continue;
      const q = (outRow + x) * 4;
      out[q] = Math.round(r / a);
      out[q + 1] = Math.round(g / a);
      out[q + 2] = Math.round(b / a);
      out[q + 3] = 255;
    }
  }
  return out;
}

/**
 * Cuts `crop` out of a `stride`-wide RGBA picture and scales it down to `width × height` by area
 * averaging. GIF pixels are either opaque or see-through: a new pixel is opaque when at least half
 * of the area it covers is, and takes the average color of the opaque part. At the same size, the
 * pixels are copied exactly.
 */
export function resampleFrame(
  rgba: Uint8ClampedArray,
  stride: number,
  crop: Rect,
  width: number,
  height: number,
): Uint8ClampedArray {
  return resampleFrameWith(rgba, stride, crop, width, height, null);
}

type Quantize = (rgba: Uint8Array, colors: number) => Palette;

/** A palette for one or more frames: the visible colors, then the see-through entry if any. */
type FramePalette = {
  visible: Palette;
  /** Index of the see-through entry: `visible.length`, when the palette has room for it. */
  slot: number | undefined;
  /** Palette index for an opaque color. */
  index: (r: number, g: number, b: number) => number;
  quantised: boolean;
};

const rgbKey = (r: number, g: number, b: number) => (r << 16) | (g << 8) | b;

function exactPalette(seen: Map<number, number>, colors: number): FramePalette {
  const visible = [...seen.keys()].map((key) => [(key >> 16) & 255, (key >> 8) & 255, key & 255]);
  return {
    visible,
    slot: visible.length < colors ? visible.length : undefined,
    index: (r, g, b) => seen.get(rgbKey(r, g, b)) ?? 0,
    quantised: false,
  };
}

function quantisedPalette(visible: Palette, colors: number): FramePalette {
  return {
    visible,
    slot: visible.length < colors ? visible.length : undefined,
    index: nearestFinder(visible),
    quantised: true,
  };
}

/**
 * How many visible colors a reduced palette gets. One entry is kept back for see-through pixels
 * when the frames have any, and also when the palette is large enough not to miss it: frames
 * that repeat what is under them are smaller written with it.
 */
function reducedCount(colors: number, transparent: boolean): number {
  return Math.max(1, colors - (transparent || colors >= 32 ? 1 : 0));
}

/** The opaque pixels of a frame, packed, for the quantiser (which reads whole 32-bit pixels). */
function opaquePixels(rgba: Uint8ClampedArray): Uint8Array {
  let opaqueCount = 0;
  for (let p = 3; p < rgba.length; p += 4) {
    if (rgba[p] !== 0) opaqueCount += 1;
  }
  const out = new Uint8Array(opaqueCount * 4);
  let at = 0;
  for (let p = 0; p < rgba.length; p += 4) {
    if (rgba[p + 3] === 0) continue;
    out[at] = rgba[p] ?? 0;
    out[at + 1] = rgba[p + 1] ?? 0;
    out[at + 2] = rgba[p + 2] ?? 0;
    out[at + 3] = 255;
    at += 4;
  }
  return out.subarray(0, at);
}

/** One frame's own palette: its exact colors when they fit, otherwise a reduced one. */
function ownPalette(rgba: Uint8ClampedArray, colors: number, quantize: Quantize): FramePalette {
  const seen = new Map<number, number>();
  let transparent = false;
  for (let p = 0; p < rgba.length; p += 4) {
    if (rgba[p + 3] === 0) {
      transparent = true;
      continue;
    }
    if (seen.size > 256) continue;
    const key = rgbKey(rgba[p] ?? 0, rgba[p + 1] ?? 0, rgba[p + 2] ?? 0);
    if (!seen.has(key)) seen.set(key, seen.size);
  }
  if (seen.size <= colors - (transparent ? 1 : 0)) return exactPalette(seen, colors);
  return quantisedPalette(quantize(opaquePixels(rgba), reducedCount(colors, transparent)), colors);
}

/** What the first pass learns about the frames to write. */
type Survey = {
  transparent: boolean;
  /** Every color in every frame, in order of appearance; null past 256. */
  colors: Map<number, number> | null;
  sample: Uint8Array;
};

function survey(frames: Iterable<Uint8ClampedArray>, totalPixels: number): Survey {
  const stride = Math.max(1, Math.ceil(totalPixels / SAMPLE_PIXELS));
  const sample = new Uint8Array(Math.ceil(totalPixels / stride) * 4);
  let sampled = 0;
  let position = 0;
  let transparent = false;
  let colors: Map<number, number> | null = new Map();
  for (const rgba of frames) {
    for (let p = 0; p < rgba.length; p += 4, position += 1) {
      if (rgba[p + 3] === 0) {
        transparent = true;
        continue;
      }
      const r = rgba[p] ?? 0;
      const g = rgba[p + 1] ?? 0;
      const b = rgba[p + 2] ?? 0;
      if (colors) {
        const key = rgbKey(r, g, b);
        if (!colors.has(key)) colors.set(key, colors.size);
        if (colors.size > 256) colors = null;
      }
      if (position % stride === 0 && sampled + 4 <= sample.length) {
        sample[sampled] = r;
        sample[sampled + 1] = g;
        sample[sampled + 2] = b;
        sample[sampled + 3] = 255;
        sampled += 4;
      }
    }
  }
  return { transparent, colors, sample: sample.slice(0, sampled) };
}

/** A frame mapped to its palette, with the picture it shows (0 see-through, else RGB + 1). */
type Prepared = {
  shows: Int32Array;
  indices: Uint8Array;
  palette: FramePalette;
  delayMs: number;
  /** The picture under it was cleared away (or there was none): it must draw everything. */
  cleared: boolean;
  /** What the picture showed before it, when not cleared. */
  under: Int32Array | null;
};

function prepare(rgba: Uint8ClampedArray, palette: FramePalette, delayMs: number) {
  const count = rgba.length / 4;
  const shows = new Int32Array(count);
  const indices = new Uint8Array(count);
  for (let p = 0; p < count; p += 1) {
    if (rgba[p * 4 + 3] === 0) {
      // Every palette is built with a see-through entry when its frames have see-through pixels.
      if (palette.slot === undefined)
        throw new Error('No see-through entry for a see-through pixel.');
      indices[p] = palette.slot;
      continue;
    }
    const index = palette.index(rgba[p * 4] ?? 0, rgba[p * 4 + 1] ?? 0, rgba[p * 4 + 2] ?? 0);
    const color = palette.visible[index] ?? [0, 0, 0];
    indices[p] = index;
    shows[p] = rgbKey(color[0] ?? 0, color[1] ?? 0, color[2] ?? 0) + 1;
  }
  return { shows, indices, palette, delayMs };
}

/** Whether going from `before` to `after` turns a shown pixel see-through, which only a clear can. */
function needsClear(before: Int32Array, after: Int32Array): boolean {
  for (let p = 0; p < before.length; p += 1) {
    if (before[p] !== 0 && after[p] === 0) return true;
  }
  return false;
}

/** The smallest rectangle holding every pixel that differs, or null when none does. */
function changedRect(before: Int32Array, after: Int32Array, width: number): Rect | null {
  let x0 = width;
  let y0 = Number.POSITIVE_INFINITY;
  let x1 = -1;
  let y1 = -1;
  for (let p = 0; p < after.length; p += 1) {
    if (before[p] === after[p]) continue;
    const x = p % width;
    const y = (p - x) / width;
    if (x < x0) x0 = x;
    if (x > x1) x1 = x;
    if (y < y0) y0 = y;
    y1 = y;
  }
  return x1 < 0 ? null : { x: x0, y: y0, width: x1 - x0 + 1, height: y1 - y0 + 1 };
}

/**
 * Writes one frame. A frame drawn over an intact picture covers only the rectangle that changes,
 * and pixels that show the same as before are left see-through, so what was there stays. A frame
 * after which some pixel turns see-through is written whole and cleared (disposal 2), and so is
 * the frame after it.
 */
function writeFrame(
  frame: Prepared,
  clearAfter: boolean,
  width: number,
  height: number,
): IndexedFrame {
  const whole = { x: 0, y: 0, width, height };
  const rect =
    frame.cleared || clearAfter || !frame.under
      ? whole
      : (changedRect(frame.under, frame.shows, width) ?? { x: 0, y: 0, width: 1, height: 1 });
  const { slot } = frame.palette;
  const under = frame.cleared ? null : frame.under;
  const indices = new Uint8Array(rect.width * rect.height);
  for (let y = 0; y < rect.height; y += 1) {
    for (let x = 0; x < rect.width; x += 1) {
      const p = (rect.y + y) * width + rect.x + x;
      const shows = frame.shows[p] ?? 0;
      const same = slot !== undefined && under !== null && under[p] === shows;
      indices[y * rect.width + x] = same && slot !== undefined ? slot : (frame.indices[p] ?? 0);
    }
  }
  const palette =
    frame.palette.slot === undefined ? frame.palette.visible : paletteWithSlot(frame.palette);
  return {
    width: rect.width,
    height: rect.height,
    left: rect.x,
    top: rect.y,
    indices,
    palette,
    ...(slot === undefined ? {} : { transparentIndex: slot }),
    delayMs: frame.delayMs,
    dispose: clearAfter ? 2 : 1,
  };
}

const withSlot = new WeakMap<FramePalette, Palette>();
/** The palette as written, the see-through entry last; the same array for the same palette. */
function paletteWithSlot(palette: FramePalette): Palette {
  let written = withSlot.get(palette);
  if (!written) {
    written = [...palette.visible, [0, 0, 0]];
    withSlot.set(palette, written);
  }
  return written;
}

export type Stage = 'compose' | 'frames' | 'write';
export type Progress = (fraction: number, stage: Stage, done: number, total: number) => void;

export type ResultFacts = {
  width: number;
  height: number;
  frames: number;
  durationMs: number;
  plays: number;
  /** The most visible colors in one frame's palette. */
  colors: number;
  perFramePalettes: boolean;
};

export type Outcome = {
  bytes: Uint8Array;
  before: SourceFacts;
  after: ResultFacts;
  /** Sentences about what was done that a person would not otherwise expect. */
  notes: string[];
};

const MAX_CACHED_PIXELS = 25_000_000;

/**
 * Rebuilds a GIF smaller: each frame composed as browsers show it, then cropped, scaled down,
 * kept or dropped and given a palette of at most `colors` entries; then written with
 * `encodeIndexedAnimation`, the loop count kept. Throws a `ToolError` in words for a file that is
 * not a GIF, a damaged one, or one over the limits.
 */
export async function shrinkGif(
  bytes: Uint8Array,
  options: Options,
  hooks: { signal?: AbortSignal; onProgress?: Progress } = {},
): Promise<Outcome> {
  const { signal, onProgress } = hooks;
  const { gif, facts } = readSource(bytes);
  const plan = planWork(facts, options);
  const groups = groupFrames(
    gif.frames.map((frame) => frame.delayMs),
    plan.keepEvery,
  );
  if (groups.length > MAX_GIF_FRAMES) {
    throw new ToolError(s.tooManyOutputFrames(groups.length, MAX_GIF_FRAMES), {
      detail: s.tooManyOutputFramesDetail,
    });
  }
  const { width, height } = plan;
  const lastNeeded = groups[groups.length - 1]?.first ?? 0;
  const stageShare = { compose: [0, 0.45], frames: [0.45, 0.9], write: [0.9, 1] } as const;
  const report = (stage: Stage, done: number, total: number) => {
    const [from, to] = stageShare[stage];
    onProgress?.(from + ((to - from) * done) / Math.max(1, total), stage, done, total);
  };
  const resampler =
    width === plan.crop.width && height === plan.crop.height
      ? null
      : createResampler(plan.crop, width, height);

  function* frames(stage: Stage): Generator<{ rgba: Uint8ClampedArray; delayMs: number }> {
    let next = 0;
    for (const shown of composeGif(gif, { to: lastNeeded })) {
      signal?.throwIfAborted();
      report(stage, shown.index + 1, lastNeeded + 1);
      const group = groups[next];
      if (!group || shown.index !== group.first) continue;
      next += 1;
      yield {
        rgba: resampleFrameWith(shown.rgba, gif.width, plan.crop, width, height, resampler),
        delayMs: group.delayMs,
      };
    }
  }

  const totalPixels = groups.length * width * height;
  const cached: Array<{ rgba: Uint8ClampedArray; delayMs: number } | undefined> | null =
    totalPixels <= MAX_CACHED_PIXELS ? [] : null;

  // First pass: are there see-through pixels, and do all the colors fit in one palette?
  const found = survey(
    (function* () {
      for (const frame of frames('compose')) {
        if (cached) cached.push(frame);
        yield frame.rgba;
      }
    })(),
    totalPixels,
  );
  const { quantize } = await import('gifenc');
  signal?.throwIfAborted();
  const limit = plan.colors - (found.transparent ? 1 : 0);
  // A file with any table of its own may need more than 256 colors in all, usually not at once.
  const perFrame = gif.frames.some((frame) => frame.localPalette);
  const shared: FramePalette | null =
    found.colors && found.colors.size <= limit
      ? exactPalette(found.colors, plan.colors)
      : perFrame
        ? null
        : quantisedPalette(
            quantize(found.sample, reducedCount(plan.colors, found.transparent)),
            plan.colors,
          );

  // Second pass: map each frame to its palette and write what changed.
  function* passTwoFrames(): Generator<{ rgba: Uint8ClampedArray; delayMs: number }> {
    if (cached) {
      for (let i = 0; i < cached.length; i += 1) {
        signal?.throwIfAborted();
        report('frames', i + 1, cached.length);
        const frame = cached[i];
        cached[i] = undefined;
        if (frame) yield frame;
      }
      return;
    }
    yield* frames('frames');
  }

  const written: IndexedFrame[] = [];
  let previous: Prepared | null = null;
  let first: Int32Array | null = null;
  let quantised = false;
  let mostColors = 0;
  for (const { rgba, delayMs } of passTwoFrames()) {
    const palette = shared ?? ownPalette(rgba, plan.colors, quantize);
    quantised ||= palette.quantised;
    mostColors = Math.max(mostColors, palette.visible.length);
    const current: Prepared = { ...prepare(rgba, palette, delayMs), cleared: true, under: null };
    if (previous) {
      const clear = needsClear(previous.shows, current.shows);
      written.push(writeFrame(previous, clear, width, height));
      current.cleared = clear;
      current.under = clear ? null : previous.shows;
    } else {
      first = current.shows;
    }
    previous = current;
  }
  if (previous && first) {
    // On the next play the first frame is drawn again: clear for it as for any other.
    written.push(writeFrame(previous, needsClear(previous.shows, first), width, height));
  }

  const out = await encodeIndexedAnimation(
    written,
    { width, height, plays: gif.plays },
    {
      signal,
      onProgress: (fraction) =>
        report('write', Math.round(fraction * written.length), written.length),
    },
  );

  const notes: string[] = [];
  if (facts.ending === 'unmarked') notes.push(s.noteUnmarked(facts.frames));
  if (facts.ending === 'cutShort') notes.push(s.noteCutShort(facts.frames));
  if (facts.frames === 1) {
    notes.push(s.noteOneFrame);
    if (plan.keepEvery > 1) notes.push(s.noteNothingToDrop);
  } else if (plan.keepEvery > 1) {
    notes.push(s.noteDropped(plan.keepEvery, written.length, facts.frames));
  }
  if (facts.frames > 1 && gif.frames.some((frame) => frame.delayMs < 20)) {
    notes.push(s.noteShortDelays);
  }
  if (plan.notEnlarged) notes.push(s.noteNotEnlarged(plan.crop.width, plan.crop.height));
  if (quantised) {
    const scaled = width !== plan.crop.width || height !== plan.crop.height;
    notes.push(scaled ? s.noteBlended : s.noteReduced);
  }

  return {
    bytes: out,
    before: facts,
    after: {
      width,
      height,
      frames: written.length,
      durationMs: written.reduce((sum, frame) => sum + frame.delayMs, 0),
      plays: gif.plays,
      colors: mostColors,
      perFramePalettes: shared === null,
    },
    notes,
  };
}

/** `cat.gif` → `cat-resized.gif`. */
export function outputName(inputName: string): string {
  return code`${baseName(inputName)}-resized.gif`;
}

/** Whether the new file is no improvement in size. */
export function notSmaller(beforeBytes: number, afterBytes: number): boolean {
  return afterBytes >= beforeBytes;
}

/** The before and after, in words: sizes and the difference first, then what changed. */
export function describeOutcome(
  outcome: Pick<Outcome, 'before' | 'after' | 'notes'>,
  beforeBytes: number,
  afterBytes: number,
): Readout {
  const { before, after } = outcome;
  const change = formatChange(beforeBytes, afterBytes);
  const gap = formatBytes(Math.abs(afterBytes - beforeBytes));
  const summary =
    afterBytes < beforeBytes
      ? {
          tone: 'ok' as const,
          text: s.smaller(
            formatBytes(afterBytes),
            formatBytes(beforeBytes),
            change.replace(/^[−-]/, ''),
          ),
        }
      : afterBytes === beforeBytes
        ? { tone: 'warn' as const, text: s.sameSize(formatBytes(afterBytes)) }
        : {
            tone: 'warn' as const,
            text: s.notSmaller(formatBytes(afterBytes), formatBytes(beforeBytes), gap),
          };
  const rows: ReadoutRow[] = [
    {
      label: s.dimensions,
      value: s.change(s.size(before.width, before.height), s.size(after.width, after.height)),
    },
    {
      label: s.frames,
      value: s.change(s.frameCount(before.frames), s.frameCount(after.frames)),
    },
    {
      label: s.oneLoop,
      value: s.change(s.duration(before.durationMs), s.duration(after.durationMs)),
    },
    { label: s.plays, value: s.times(after.plays) },
    { label: s.colorsUsed, value: s.colorsAfter(after.colors, after.perFramePalettes) },
  ];
  return {
    summary,
    sections: [
      {
        kind: 'stats',
        stats: [
          { label: s.newGif, value: formatBytes(afterBytes) },
          { label: s.original, value: formatBytes(beforeBytes) },
          {
            label: s.difference,
            value:
              afterBytes === beforeBytes
                ? s.noChange
                : afterBytes < beforeBytes
                  ? s.less(gap, change)
                  : s.more(gap, change),
          },
        ],
      },
      { kind: 'rows', rows },
      ...(afterBytes >= beforeBytes
        ? [{ kind: 'note' as const, tone: 'warn' as const, text: s.notSmallerAdvice }]
        : []),
      ...outcome.notes.map((text) => ({ kind: 'note' as const, tone: 'info' as const, text })),
    ],
  };
}
