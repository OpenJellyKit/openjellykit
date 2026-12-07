import {
  composeGif,
  readGif,
  shownDelayMs,
  shownDurationMs,
  type GifFile,
} from '@/engines/gif-decode';
import { encodeGif, MAX_GIF_FRAMES, MAX_GIF_SIDE, type GifFrame } from '@/engines/gif-encode';
import { ToolError } from '@/lib/errors';
import {
  blendStamp,
  flatten,
  parseHex,
  planMotion,
  type GifSummary,
  type JobHooks,
  type JobReport,
  type JobSettings,
  type StampImage,
} from './plan';
import { s } from './strings';

export {
  BLINK_MS,
  LINE_HEIGHT,
  MAX_STAMP_PIXELS,
  MAX_STAMP_SIDE,
  SAMPLE_NAME,
  blendStamp,
  flatten,
  isScrolling,
  marginFor,
  outputName,
  parseHex,
  planMotion,
  planStamp,
  resolveRange,
  restingPosition,
  textShows,
  textSummary,
  type FrameRange,
  type GifSummary,
  type JobHooks,
  type JobReport,
  type JobSettings,
  type Motion,
  type Placement,
  type Rgb,
  type StampImage,
  type StampPlan,
} from './plan';
export { makeSampleGif } from './sample';

/** The encoder's frame cap: a longer GIF is refused before anything is decoded. */
export const MAX_FRAMES = MAX_GIF_FRAMES;
/**
 * Every composed frame is held until the encoder has them all (it needs them together for a
 * steady palette), at 4 bytes a pixel: 30 million pixels is 120 MB, which a phone survives.
 */
export const MAX_TOTAL_PIXELS = 30_000_000;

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
