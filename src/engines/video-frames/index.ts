/**
 * Video frames engine: pick frames out of a video file with the browser's own decoder, and the
 * arithmetic around it (which times, what size, how a contact sheet is laid out). `openVideo`
 * needs a browser's main thread; everything else runs anywhere. See README.md.
 */

import { context2d, createCanvas } from '@/lib/files';
import { openVideoWith, type OpenedVideo, type OpenOptions, type VideoEnv } from './video';

export {
  centredTimes,
  checkCanvasSize,
  checkFrameCount,
  checkFrameMemory,
  clampTime,
  clipRange,
  END_MARGIN,
  fitText,
  fitWidth,
  formatTimecode,
  gridLayout,
  intervalTimes,
  lastFrameTime,
  MAX_CANVAS_SIDE,
  scaleSize,
  spreadTimes,
  timecodeForName,
  type GridCell,
  type GridLayout,
  type GridOptions,
  type Size,
} from './plan';
export {
  openVideoWith,
  type FrameOptions,
  type FramesOptions,
  type OpenedVideo,
  type OpenOptions,
  type VideoEnv,
  type VideoFrame,
  type VideoLike,
} from './video';

function nextPaint(): Promise<void> {
  return new Promise((resolve) => {
    // Paints stop in a hidden tab; the timer keeps the work going there.
    const timer = setTimeout(resolve, 50);
    requestAnimationFrame(() => {
      clearTimeout(timer);
      resolve();
    });
  });
}

const browserEnv: VideoEnv = {
  createVideo: () => document.createElement('video'),
  attach(video) {
    const element = video as HTMLVideoElement;
    // In the page but out of sight: some browsers decode nothing for a detached element.
    element.setAttribute('aria-hidden', 'true');
    element.tabIndex = -1;
    Object.assign(element.style, {
      position: 'fixed',
      left: '0',
      top: '0',
      width: '2px',
      height: '2px',
      opacity: '0',
      pointerEvents: 'none',
    });
    document.body.append(element);
    return () => element.remove();
  },
  createObjectURL: (blob) => URL.createObjectURL(blob),
  revokeObjectURL: (url) => URL.revokeObjectURL(url),
  nextPaint,
  createCanvas,
  context: context2d,
  draw: (context, video, x, y, w, h) => context.drawImage(video as HTMLVideoElement, x, y, w, h),
  setTimeout: (callback, ms) => setTimeout(callback, ms),
  clearTimeout: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>),
};

/**
 * Opens a video file for frame grabbing. Throws a `ToolError` in plain words when this browser
 * cannot play it, when it has sound but no picture, or when its length cannot be found. Call
 * `close()` when done.
 */
export function openVideo(blob: Blob, options: OpenOptions = {}): Promise<OpenedVideo> {
  return openVideoWith(blob, browserEnv, options);
}
