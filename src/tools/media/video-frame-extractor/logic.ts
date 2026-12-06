import {
  checkCanvasSize,
  checkFrameCount,
  checkFrameMemory,
  clampTime,
  clipRange,
  intervalTimes,
  scaleSize,
  spreadTimes,
  timecodeForName,
  type Size,
} from '@/engines/video-frames';
import { baseName } from '@/lib/files';
import { code } from '@/lib/strings';
import type { Options } from './options';

/** The most frames one run saves. */
export const MAX_FRAMES = 300;
/** Saved frames stay in memory until downloaded; past this many pixels in all, that is too much. */
export const MAX_OUTPUT_PIXELS = 300_000_000;
/** One step of the frame buttons: a frame at 30 fps, the most common rate. */
export const FRAME_STEP = 1 / 30;

export type VideoFacts = { duration: number; width: number; height: number };

export type FramePlan = {
  times: number[];
  size: Size;
  type: 'image/png' | 'image/jpeg' | 'image/webp';
  extension: string;
  quality: number;
};

const FORMATS = {
  png: { type: 'image/png', extension: 'png' },
  jpeg: { type: 'image/jpeg', extension: 'jpg' },
  webp: { type: 'image/webp', extension: 'webp' },
} as const;

/**
 * Which frames to save, how large and in what format. Throws a `ToolError` for an empty part,
 * more than `MAX_FRAMES` frames, or more pixels than can be held until they are downloaded.
 */
export function planFrames(
  options: Options,
  video: VideoFacts,
  maxCanvasPixels: number,
): FramePlan {
  const size = scaleSize(video, Number(options.scale));
  checkCanvasSize(size, maxCanvasPixels);
  let times: number[];
  if (options.mode === 'single') {
    times = [clampTime(options.time, video.duration)];
  } else {
    const { start, end } = clipRange(video.duration, options.start, options.end);
    if (options.mode === 'interval') {
      times = intervalTimes(start, end, Math.max(0.04, options.every), MAX_FRAMES);
    } else {
      const count = Math.max(2, Math.round(options.count));
      checkFrameCount(count, MAX_FRAMES);
      times = spreadTimes(start, end, count);
    }
  }
  checkFrameMemory(times.length, size, MAX_OUTPUT_PIXELS);
  const format = FORMATS[options.format];
  return {
    times,
    size,
    type: format.type,
    extension: format.extension,
    quality: options.quality,
  };
}

/** Moves `time` by `delta` seconds, kept inside the video and rounded to the millisecond. */
export function stepTime(time: number, delta: number, duration: number): number {
  return Math.round(clampTime(time + delta, duration) * 1000) / 1000;
}

/** `clip-00h01m02.250s.png`: the video's name and the frame's time, sortable. */
export function frameFileName(videoName: string, time: number, extension: string): string {
  return code`${baseName(videoName) || code`video`}-${timecodeForName(time)}.${extension}`;
}

/** `clip-frames.zip`. */
export function zipFileName(videoName: string): string {
  return code`${baseName(videoName) || code`video`}-frames.zip`;
}

/** The preview's size: the video's shape, at most `maxWidth` wide. */
export function previewSize(video: Size, maxWidth: number): Size {
  const scale = Math.min(1, maxWidth / Math.max(1, video.width));
  return {
    width: Math.max(1, Math.round(video.width * scale)),
    height: Math.max(1, Math.round(video.height * scale)),
  };
}
