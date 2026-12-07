import {
  anchorOf,
  graphemes,
  measureBlock,
  placeBlock,
  wrapText,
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
