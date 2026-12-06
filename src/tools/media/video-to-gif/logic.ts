import { MAX_GIF_FRAMES, type GifOptions } from '@/engines/gif-encode';
import {
  checkFrameCount,
  checkFrameMemory,
  clipRange,
  fitWidth,
  type Size,
} from '@/engines/video-frames';
import { baseName } from '@/lib/files';
import { code } from '@/lib/strings';
import type { Options } from './options';

/** Frames are held as raw pixels until encoded: about 160 MB, which phones can spare. */
export const MAX_FRAME_PIXELS = 40_000_000;
/** Above this estimate the tool warns that the GIF will be large. */
export const LARGE_BYTES = 8 * 1024 * 1024;

export type VideoFacts = { duration: number; width: number; height: number };

export type GifPlan = {
  start: number;
  end: number;
  /** One per frame, in seconds. */
  times: number[];
  /** One per frame, whole multiples of 10 ms that add up to the clip's length. */
  delaysMs: number[];
  size: Size;
  estimateBytes: number;
  large: boolean;
  encoder: GifOptions;
};

/**
 * How long each of `count` frames shows at `fps`. GIF stores hundredths of a second, so each delay
 * is rounded where the running total lands, which keeps the whole clip at its real length instead
 * of drifting (15 fps alternates 70 and 60 ms rather than always 70).
 */
export function frameDelays(count: number, fps: number): number[] {
  return Array.from(
    { length: count },
    (_, i) => (Math.round(((i + 1) * 100) / fps) - Math.round((i * 100) / fps)) * 10,
  );
}

/**
 * A rough size for the GIF: palette index bits per pixel, times what LZW typically leaves of them
 * for video (dithering adds noise, which compresses worse), plus palettes and frame headers.
 * Shown as an estimate only; the real size is shown once it is made.
 */
export function estimateGifBytes(
  frames: number,
  size: Size,
  colors: number,
  dither: GifOptions['dither'],
  palette: GifOptions['palette'],
): number {
  const bits = Math.log2(Math.max(2, colors));
  const kept = dither === 'floyd-steinberg' ? 0.85 : dither === 'ordered' ? 0.6 : 0.45;
  const pixels = (frames * size.width * size.height * bits * kept) / 8;
  const palettes = (palette === 'per-frame' ? frames : 1) * colors * 3;
  return Math.round(pixels + palettes + frames * 30 + 800);
}

/**
 * Everything the GIF needs before any frame is taken: the part of the video, the frame times and
 * delays, the size and the encoder's options. Throws a `ToolError` for an empty part, too many
 * frames, or more than memory can hold.
 */
export function planGif(options: Options, video: VideoFacts): GifPlan {
  const { start, end } = clipRange(video.duration, options.start, options.end);
  const fps = Number(options.fps);
  const count = Math.max(1, Math.round((end - start) * fps));
  checkFrameCount(count, MAX_GIF_FRAMES);
  const size = fitWidth(video, options.width);
  checkFrameMemory(count, size, MAX_FRAME_PIXELS);
  const times = Array.from({ length: count }, (_, i) => Math.round((start + i / fps) * 1e6) / 1e6);
  const colors = Number(options.colors);
  const estimateBytes = estimateGifBytes(count, size, colors, options.dither, options.palette);
  return {
    start,
    end,
    times,
    delaysMs: frameDelays(count, fps),
    size,
    estimateBytes,
    large: estimateBytes > LARGE_BYTES,
    encoder: {
      width: size.width,
      height: size.height,
      colors,
      dither: options.dither,
      palette: options.palette,
      plays: Math.max(0, Math.round(options.plays)),
    },
  };
}

/** `clip.mp4` becomes `clip.gif`. */
export function gifName(fileName: string): string {
  return code`${baseName(fileName) || code`video`}.gif`;
}

/** The preview's size: the video's shape, at most `maxWidth` wide. */
export function previewSize(video: Size, maxWidth: number): Size {
  return fitWidth(video, maxWidth);
}
