import {
  composeGif,
  readGif,
  shownDelayMs,
  shownDurationMs,
  type GifFile,
} from '@/engines/gif-decode';
import { encodeGif, MAX_GIF_FRAMES, MAX_GIF_SIDE, type GifFrame } from '@/engines/gif-encode';
import {
  anchorOf,
  graphemes,
  placeBlock,
  wrapText,
  measureBlock,
  type Measure,
  type Point,
  type Size,
  type TextAlign,
} from '@/engines/image-text-layer';
import { ToolError } from '@/lib/errors';
import { baseName } from '@/lib/files';
import { code } from '@/lib/strings';
import type { Options } from './options';
import { s } from './strings';

/** The encoder's frame cap: a longer GIF is refused before anything is decoded. */
export const MAX_FRAMES = MAX_GIF_FRAMES;
/**
 * Every composed frame is held until the encoder has them all (it needs them together for a
 * steady palette), at 4 bytes a pixel: 30 million pixels is 120 MB, which a phone survives.
 */
export const MAX_TOTAL_PIXELS = 30_000_000;
/** Leading as a multiple of the text size. */
export const LINE_HEIGHT = 1.2;
/** The text layer is a canvas: keep it within what every browser, iPhones included, will draw. */
export const MAX_STAMP_SIDE = 8192;
export const MAX_STAMP_PIXELS = 16_000_000;
/** One half of a blink: on this long, then off this long. */
export const BLINK_MS = 500;

export type Motion = Options['motion'];
export type Rgb = [number, number, number];

/** What the page needs to know about a GIF before anything is drawn. */
export type GifSummary = {
  width: number;
  height: number;
  frames: number;
  plays: number;
  /** Each frame's delay as browsers show it (under 20 ms counts as 100 ms). */
  delaysMs: number[];
  durationMs: number;
  truncated: boolean;
};

/** Reads a GIF's structure and refuses one this tool cannot re-encode within its budget. */
export function readEditableGif(bytes: Uint8Array): GifFile {
  const gif = readGif(bytes, { maxFrames: MAX_FRAMES });
  checkBudget(gif);
  return gif;
}

/** Throws a `ToolError` for a GIF over the frame, side or memory budget. */
export function checkBudget(gif: Pick<GifFile, 'width' | 'height' | 'frames' | 'capped'>): void {
  if (gif.capped) {
    throw new ToolError(s.tooManyFrames(MAX_FRAMES), { detail: s.tooManyFramesDetail });
  }
  if (gif.width > MAX_GIF_SIDE || gif.height > MAX_GIF_SIDE) {
    throw new ToolError(s.tooWide(gif.width, gif.height, MAX_GIF_SIDE));
  }
  if (gif.frames.length * gif.width * gif.height > MAX_TOTAL_PIXELS) {
    throw new ToolError(
      s.tooMuch(gif.frames.length, gif.width, gif.height, MAX_TOTAL_PIXELS / 1e6),
      { detail: s.tooMuchDetail },
    );
  }
}

export function summarize(gif: GifFile): GifSummary {
  return {
    width: gif.width,
    height: gif.height,
    frames: gif.frames.length,
    plays: gif.plays,
    delaysMs: gif.frames.map((frame) => shownDelayMs(frame.delayMs)),
    durationMs: shownDurationMs(gif),
    truncated: gif.truncated,
  };
}

export type FrameRange = { from: number; to: number };

/** The frames that carry the text, 0-based and inclusive. Throws for a range outside the file. */
export function resolveRange(
  options: Pick<Options, 'frames' | 'from' | 'to'>,
  count: number,
): FrameRange {
  if (options.frames === 'all') return { from: 0, to: count - 1 };
  const from = Math.max(1, Math.round(options.from));
  const to = Math.max(1, Math.round(options.to));
  if (from > count) throw new ToolError(s.rangeStartsAfter(from, count));
  if (to > count) throw new ToolError(s.rangeEndsAfter(to, count));
  if (to < from) throw new ToolError(s.rangeBackwards);
  return { from: from - 1, to: to - 1 };
}

export function isScrolling(motion: Motion): boolean {
  return motion === 'scroll-left' || motion === 'scroll-right';
}

/** Space kept clear at the picture's edges by the nine positions. */
export function marginFor(picture: Size): number {
  return Math.round(Math.min(picture.width, picture.height) * 0.04);
}

/** How the text is laid out: its lines and the size of the layer they are drawn on. */
export type StampPlan = {
  lines: string[];
  fontSize: number;
  outlineWidth: number;
  align: TextAlign;
  /** The text block itself. */
  blockWidth: number;
  blockHeight: number;
  /** Room around the block for the outline and for letters that reach past their box. */
  pad: number;
  /** The layer: the block plus `pad` on every side, in whole pixels. */
  width: number;
  height: number;
  /** The block is larger than the picture inside its margins, so part of it is cut off. */
  cutOff: boolean;
};

type TextOptions = Pick<Options, 'text' | 'size' | 'outline' | 'position' | 'motion'>;

/**
 * Lays out the text for a picture of `picture` size: wrapped to the picture's width, or kept on
 * the lines the person typed when it scrolls. Throws for empty text and for a layer too large for
 * a canvas.
 */
export function planStamp(options: TextOptions, picture: Size, measure: Measure): StampPlan {
  if (!options.text.trim()) throw new ToolError(s.noText);
  const fontSize = Math.max(1, Math.round((picture.width * options.size) / 100));
  const margin = marginFor(picture);
  const scrolling = isScrolling(options.motion);
  const maxWidth = scrolling
    ? Number.POSITIVE_INFINITY
    : Math.max(fontSize, picture.width - 2 * margin);
  const lines = wrapText(options.text, maxWidth, fontSize, measure);
  const block = measureBlock(lines, fontSize, LINE_HEIGHT, measure);
  const outlineWidth = (fontSize * options.outline) / 100;
  const pad = Math.ceil(outlineWidth + fontSize * 0.25) + 1;
  const width = Math.ceil(block.width) + 2 * pad;
  const height = Math.ceil(block.height) + 2 * pad;
  if (width > MAX_STAMP_SIDE || height > MAX_STAMP_SIDE || width * height > MAX_STAMP_PIXELS) {
    throw new ToolError(s.textTooLarge);
  }
  const anchor = anchorOf(options.position);
  const room = { width: picture.width - 2 * margin, height: picture.height - 2 * margin };
  return {
    lines,
    fontSize,
    outlineWidth,
    align: anchor.x === 0 ? 'left' : anchor.x === 1 ? 'right' : 'center',
    blockWidth: block.width,
    blockHeight: block.height,
    pad,
    width,
    height,
    cutOff: block.height > room.height || (!scrolling && block.width > room.width + 0.5),
  };
}

/** Top-left of the text layer when the text is at rest: its position plus the nudges. */
export function restingPosition(
  options: Pick<Options, 'position' | 'offsetX' | 'offsetY'>,
  picture: Size,
  stamp: Pick<StampPlan, 'blockWidth' | 'blockHeight' | 'pad'>,
): Point {
  const at = placeBlock(
    picture,
    { width: stamp.blockWidth, height: stamp.blockHeight },
    anchorOf(options.position),
    marginFor(picture),
  );
  return {
    x: Math.round(at.x - stamp.pad + (picture.width * options.offsetX) / 100),
    y: Math.round(at.y - stamp.pad + (picture.height * options.offsetY) / 100),
  };
}

/** Where the text layer goes on one frame, and how opaque it is. */
export type Placement = { x: number; y: number; opacity: number };

/**
 * The text's placement on every frame of the GIF: null outside `range`, and inside it a pure
 * function of the frame's place in the range (and, for blinking, of the delays before it).
 *
 * - none: at rest on every frame.
 * - scroll-left / scroll-right: across the whole width, from just off one edge to just off the
 *   other, at an even pace per frame, sampled at the middle of each step so the loop has no
 *   repeated frame.
 * - slide-left / slide-up: from just off the left or bottom edge to the resting place over the
 *   first half of the range, then at rest.
 * - fade-in: opacity rising evenly to full over the first half of the range.
 * - blink: shown while the time since the range began is in an even half second.
 */
export function planMotion(
  motion: Motion,
  range: FrameRange,
  delaysMs: readonly number[],
  rest: Point,
  stamp: Size,
  picture: Size,
): (Placement | null)[] {
  const count = range.to - range.from + 1;
  const half = Math.max(1, Math.ceil(count / 2));
  let elapsed = 0;
  return delaysMs.map((delay, index) => {
    if (index < range.from || index > range.to) return null;
    const step = index - range.from;
    const startedAt = elapsed;
    elapsed += delay;
    const settle = Math.min(1, (step + 1) / half);
    switch (motion) {
      case 'scroll-left': {
        const t = (step + 0.5) / count;
        return {
          x: Math.round(picture.width - t * (picture.width + stamp.width)),
          y: rest.y,
          opacity: 1,
        };
      }
      case 'scroll-right': {
        const t = (step + 0.5) / count;
        return {
          x: Math.round(-stamp.width + t * (picture.width + stamp.width)),
          y: rest.y,
          opacity: 1,
        };
      }
      case 'slide-left': {
        const start = -stamp.width;
        return { x: Math.round(start + (rest.x - start) * settle), y: rest.y, opacity: 1 };
      }
      case 'slide-up': {
        const start = picture.height;
        return { x: rest.x, y: Math.round(start + (rest.y - start) * settle), opacity: 1 };
      }
      case 'fade-in':
        return { x: rest.x, y: rest.y, opacity: settle };
      case 'blink':
        return Math.floor(startedAt / BLINK_MS) % 2 === 0
          ? { x: rest.x, y: rest.y, opacity: 1 }
          : null;
      default:
        return { x: rest.x, y: rest.y, opacity: 1 };
    }
  });
}

/**
 * Whether any frame shows some of the text: a placement puts the block, or its outline, at least
 * partly on the picture. False when the nudges have moved it wholly off, so nothing would be drawn.
 */
export function textShows(
  placements: readonly (Placement | null)[],
  stamp: Pick<StampPlan, 'pad' | 'blockWidth' | 'blockHeight' | 'outlineWidth'>,
  picture: Size,
): boolean {
  const inset = stamp.pad - stamp.outlineWidth;
  const width = stamp.blockWidth + 2 * stamp.outlineWidth;
  const height = stamp.blockHeight + 2 * stamp.outlineWidth;
  return placements.some((placement) => {
    if (!placement || placement.opacity <= 0) return false;
    const left = placement.x + inset;
    const top = placement.y + inset;
    return left < picture.width && left + width > 0 && top < picture.height && top + height > 0;
  });
}

/** `#rrggbb` as three bytes; anything else reads as white. */
export function parseHex(color: string): Rgb {
  const match = /^#([0-9a-f]{6})$/i.exec(color.trim());
  const value = match ? Number.parseInt(match[1] ?? 'ffffff', 16) : 0xffffff;
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
}

/**
 * Puts the picture on `background` and makes every pixel opaque, in place, as the encoder writes
 * no see-through pixels. Returns whether any pixel was not fully opaque.
 */
export function flatten(rgba: Uint8ClampedArray, background: Rgb): boolean {
  const [br, bg, bb] = background;
  let seeThrough = false;
  for (let i = 0; i < rgba.length; i += 4) {
    const alpha = rgba[i + 3] ?? 255;
    if (alpha === 255) continue;
    seeThrough = true;
    const a = alpha / 255;
    rgba[i] = (rgba[i] ?? 0) * a + br * (1 - a);
    rgba[i + 1] = (rgba[i + 1] ?? 0) * a + bg * (1 - a);
    rgba[i + 2] = (rgba[i + 2] ?? 0) * a + bb * (1 - a);
    rgba[i + 3] = 255;
  }
  return seeThrough;
}

/** The drawn text: straight (not premultiplied) RGBA, as a canvas hands it back. */
export type StampImage = { rgba: Uint8ClampedArray; width: number; height: number };

/**
 * Lays `stamp` over an opaque picture, in place, with its top-left at (x, y) and its own alpha
 * scaled by `opacity`. Whatever falls outside the picture is cut off.
 */
export function blendStamp(
  target: Uint8ClampedArray,
  picture: Size,
  stamp: StampImage,
  placement: Placement,
): void {
  const opacity = Math.min(1, Math.max(0, placement.opacity));
  if (opacity === 0) return;
  const x0 = Math.max(0, placement.x);
  const y0 = Math.max(0, placement.y);
  const x1 = Math.min(picture.width, placement.x + stamp.width);
  const y1 = Math.min(picture.height, placement.y + stamp.height);
  for (let y = y0; y < y1; y += 1) {
    let from = ((y - placement.y) * stamp.width + (x0 - placement.x)) * 4;
    let to = (y * picture.width + x0) * 4;
    for (let x = x0; x < x1; x += 1, from += 4, to += 4) {
      const alpha = stamp.rgba[from + 3] ?? 0;
      if (alpha === 0) continue;
      const a = (alpha / 255) * opacity;
      target[to] = (stamp.rgba[from] ?? 0) * a + (target[to] ?? 0) * (1 - a);
      target[to + 1] = (stamp.rgba[from + 1] ?? 0) * a + (target[to + 1] ?? 0) * (1 - a);
      target[to + 2] = (stamp.rgba[from + 2] ?? 0) * a + (target[to + 2] ?? 0) * (1 - a);
    }
  }
}

/** Everything the worker needs, decided on the page from the options and the text layer. */
export type JobSettings = {
  range: FrameRange;
  motion: Motion;
  rest: Point;
  background: string;
  palette: Options['palette'];
  dither: boolean;
};

export type JobReport = {
  frames: number;
  plays: number;
  width: number;
  height: number;
  /** Some pixel of the original was see-through and now shows the background. */
  hadTransparency: boolean;
  /** Frames whose stored delay was under 20 ms, saved as the 100 ms browsers show. */
  raisedDelays: number;
  truncated: boolean;
};

export type JobHooks = {
  signal?: AbortSignal;
  /** Share done, 0 to 1, and the frame being drawn (null once encoding has begun). */
  onProgress?: (fraction: number, frame: number | null) => void;
};

/**
 * Draws the text on the GIF's frames and writes a new GIF: the same frame count, the same delay on
 * every frame (a delay under 20 ms becomes the 100 ms browsers show it for), the same play count,
 * each frame the whole picture a viewer would have seen, put on `background` where it was
 * see-through, with the text on the frames in `range` and nowhere else.
 */
export async function addTextToGif(
  bytes: Uint8Array,
  settings: JobSettings,
  stamp: StampImage,
  hooks: JobHooks = {},
): Promise<{ bytes: Uint8Array; report: JobReport }> {
  const gif = readEditableGif(bytes);
  const picture = { width: gif.width, height: gif.height };
  const count = gif.frames.length;
  if (
    settings.range.from < 0 ||
    settings.range.to >= count ||
    settings.range.to < settings.range.from
  ) {
    throw new ToolError(s.rangeEndsAfter(settings.range.to + 1, count));
  }
  const delays = gif.frames.map((frame) => shownDelayMs(frame.delayMs));
  const placements = planMotion(
    settings.motion,
    settings.range,
    delays,
    settings.rest,
    stamp,
    picture,
  );
  const background = parseHex(settings.background);
  const frames: GifFrame[] = [];
  let hadTransparency = false;
  for (const composed of composeGif(gif)) {
    hooks.signal?.throwIfAborted();
    if (flatten(composed.rgba, background)) hadTransparency = true;
    const placement = placements[composed.index];
    if (placement) blendStamp(composed.rgba, picture, stamp, placement);
    frames.push({ rgba: composed.rgba, delayMs: delays[composed.index] ?? 100 });
    hooks.onProgress?.((0.4 * (composed.index + 1)) / count, composed.index + 1);
  }
  const out = await encodeGif(
    frames,
    {
      width: gif.width,
      height: gif.height,
      colors: 256,
      dither: settings.dither ? 'ordered' : 'none',
      palette: settings.palette,
      plays: gif.plays,
    },
    {
      signal: hooks.signal,
      onProgress: (fraction) => hooks.onProgress?.(0.4 + 0.6 * fraction, null),
    },
  );
  return {
    bytes: out,
    report: {
      frames: count,
      plays: gif.plays,
      width: gif.width,
      height: gif.height,
      hadTransparency,
      raisedDelays: gif.frames.filter((frame) => frame.delayMs < 20).length,
      truncated: gif.truncated,
    },
  };
}

/** One frame as a viewer shows it, on `background`, for the preview. */
export function previewFrame(gif: GifFile, index: number, background: string): Uint8ClampedArray {
  const at = Math.min(Math.max(0, index), gif.frames.length - 1);
  for (const composed of composeGif(gif, { from: at, to: at })) {
    flatten(composed.rgba, parseHex(background));
    return composed.rgba;
  }
  return new Uint8ClampedArray(gif.width * gif.height * 4);
}

/** What the sample is called in the page and its download. */
export const SAMPLE_NAME = code`sample.gif`;

/** The download's name: the original's, marked as having text. */
export function outputName(inputName: string): string {
  return code`${baseName(inputName) || 'animation'}-text.gif`;
}

/**
 * The text's first non-blank line for the descriptions of the preview and the result, cut to `max`
 * user-perceived characters (an emoji sequence or a letter with its accents counts as one).
 */
export function textSummary(text: string, max = 60): string {
  const line = text.split(/\r\n?|\n/).find((part) => part.trim() !== '') ?? '';
  const characters = graphemes(line.trim());
  if (characters.length <= max) return characters.join('');
  return `${characters.slice(0, max - 1).join('')}…`;
}

/**
 * A small animated GIF made here, for trying the tool: a ball crossing a sky over grass, twelve
 * frames of 80 ms, looping forever.
 */
export async function makeSampleGif(): Promise<Uint8Array> {
  const width = 200;
  const height = 120;
  const frames: GifFrame[] = [];
  for (let n = 0; n < 12; n += 1) {
    const rgba = new Uint8ClampedArray(width * height * 4);
    const cx = 20 + n * 15;
    const cy = 50 - Math.round(25 * Math.sin((Math.PI * n) / 11));
    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        const p = (y * width + x) * 4;
        const grass = y > 90;
        const ball = (x - cx) ** 2 + (y - cy) ** 2 <= 100;
        rgba[p] = ball ? 240 : grass ? 60 : 90 + Math.round((y / 90) * 80);
        rgba[p + 1] = ball ? 120 : grass ? 150 : 150 + Math.round((y / 90) * 60);
        rgba[p + 2] = ball ? 40 : grass ? 60 : 230;
        rgba[p + 3] = 255;
      }
    }
    frames.push({ rgba, delayMs: 80 });
  }
  return encodeGif(frames, {
    width,
    height,
    colors: 64,
    dither: 'none',
    palette: 'shared',
    plays: 0,
  });
}
