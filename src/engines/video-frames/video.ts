/**
 * Frames from a video file with the browser's own decoder: a hidden, muted <video> on a blob: URL,
 * sought to each time and drawn once the frame is really on show. Works on the main thread only
 * (a worker has no <video>). The browser parts are reached through `VideoEnv`, so the waiting and
 * the error handling are tested with a stand-in element.
 */

import { abortError, ToolError } from '@/lib/errors';
import { releaseCanvas, type CanvasLike } from '@/lib/files';
import { clampTime, formatTimecode } from './plan';
import { s } from './strings';

/** The parts of HTMLVideoElement this engine uses. */
export type VideoLike = {
  src: string;
  currentTime: number;
  readonly duration: number;
  readonly videoWidth: number;
  readonly videoHeight: number;
  readonly readyState: number;
  readonly seeking?: boolean;
  readonly error: { code: number } | null;
  muted: boolean;
  playsInline: boolean;
  preload: string;
  addEventListener(type: string, listener: () => void): void;
  removeEventListener(type: string, listener: () => void): void;
  removeAttribute(name: string): void;
  load(): void;
  requestVideoFrameCallback?: (callback: () => void) => number;
  cancelVideoFrameCallback?: (handle: number) => void;
};

type Context2d = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

export type VideoEnv = {
  createVideo(): VideoLike;
  /** Puts the element where the browser will decode it; returns how to take it away. */
  attach(video: VideoLike): () => void;
  createObjectURL(blob: Blob): string;
  revokeObjectURL(url: string): void;
  /** Resolves after the next paint, or soon after when the page is hidden and paints stop. */
  nextPaint(): Promise<void>;
  createCanvas(width: number, height: number): CanvasLike;
  context(canvas: CanvasLike): Context2d;
  draw(context: Context2d, video: VideoLike, x: number, y: number, w: number, h: number): void;
  setTimeout(callback: () => void, ms: number): unknown;
  clearTimeout(handle: unknown): void;
};

export type OpenOptions = {
  signal?: AbortSignal;
  /** How long to wait for the browser to read the file's header or show a frame. Default 30 s. */
  timeoutMs?: number;
};

export type FrameOptions = {
  /** Size to draw the frame at. Default: the video's own size. */
  width?: number;
  height?: number;
  signal?: AbortSignal;
};

export type FramesOptions = FrameOptions & {
  /** Called after each frame with the share done, 0 to 1. */
  onProgress?: (fraction: number) => void;
};

export type VideoFrame = {
  /** Position in the list of times asked for. */
  index: number;
  /** The time asked for, after clamping to the video. */
  time: number;
  /** Holds this frame until the iteration moves on; it is reused for the next one. */
  canvas: CanvasLike;
};

export type OpenedVideo = {
  /** Seconds, always finite and greater than 0. */
  readonly duration: number;
  readonly width: number;
  readonly height: number;
  /** Seeks and resolves once the frame at `time` (clamped to the video) is on show. */
  seek(time: number, signal?: AbortSignal): Promise<number>;
  /** Draws the frame on show now. */
  draw(context: Context2d, x: number, y: number, width: number, height: number): void;
  /** The frame at `time` on a new canvas of its own. Release it when done. */
  frameAt(time: number, options?: FrameOptions): Promise<CanvasLike>;
  /** The frames at `times`, one at a time, on one canvas that is reused. */
  frames(times: readonly number[], options?: FramesOptions): AsyncGenerator<VideoFrame>;
  /** Stops decoding, releases the element and revokes the URL. Safe to call twice. */
  close(): void;
};

const HAVE_CURRENT_DATA = 2;
/** Seeking this far makes a file with no stated length find its real end. */
const FAR_AWAY = 1e7;

function cannotPlay(): ToolError {
  return new ToolError(s.cannotPlay, { detail: s.cannotPlayDetail });
}

/**
 * Waits for one of `events` on `video` (and, with `done`, until it says so). Rejects with `failure()` on an `error` event or after
 * `timeoutMs`, and with an abort error when `signal` fires.
 */
function waitFor(
  env: VideoEnv,
  video: VideoLike,
  events: string[],
  timeoutMs: number,
  failure: () => Error,
  signal?: AbortSignal,
  done?: () => boolean,
): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(abortError());
      return;
    }
    let timer: unknown = null;
    const finish = (error?: Error) => {
      for (const type of events) video.removeEventListener(type, onEvent);
      video.removeEventListener('error', onError);
      signal?.removeEventListener('abort', onAbort);
      env.clearTimeout(timer);
      if (error) reject(error);
      else resolve();
    };
    const onEvent = () => {
      if (!done || done()) finish();
    };
    const onError = () => finish(failure());
    const onAbort = () => finish(abortError());
    for (const type of events) video.addEventListener(type, onEvent);
    video.addEventListener('error', onError);
    signal?.addEventListener('abort', onAbort);
    timer = env.setTimeout(() => finish(failure()), timeoutMs);
    if (done?.()) finish();
  });
}

/** Opens a video with the given browser parts. `openVideo` is this with the real ones. */
export async function openVideoWith(
  blob: Blob,
  env: VideoEnv,
  options: OpenOptions = {},
): Promise<OpenedVideo> {
  const { signal } = options;
  const timeoutMs = options.timeoutMs ?? 30_000;
  signal?.throwIfAborted();
  const url = env.createObjectURL(blob);
  const video = env.createVideo();
  video.muted = true;
  video.playsInline = true;
  video.preload = 'auto';
  const detach = env.attach(video);
  let closed = false;
  const close = () => {
    if (closed) return;
    closed = true;
    video.removeAttribute('src');
    try {
      video.load();
    } catch {
      // Already torn down.
    }
    detach();
    env.revokeObjectURL(url);
  };

  try {
    video.src = url;
    await waitFor(
      env,
      video,
      ['loadedmetadata'],
      timeoutMs,
      cannotPlay,
      signal,
      () => video.readyState >= 1,
    );
    if (video.error) throw cannotPlay();
    if (!(video.videoWidth > 0 && video.videoHeight > 0)) {
      throw new ToolError(s.noPicture, { detail: s.noPictureDetail });
    }

    if (!(Number.isFinite(video.duration) && video.duration > 0)) {
      // Recordings that never state their length (some WebM files) report Infinity until the
      // browser has looked at the end, which a seek far past it makes it do.
      video.currentTime = FAR_AWAY;
      const known = () => Number.isFinite(video.duration) && video.duration > 0;
      await waitFor(
        env,
        video,
        ['durationchange', 'seeked', 'timeupdate'],
        timeoutMs,
        () => new ToolError(s.unknownLength, { detail: s.unknownLengthDetail }),
        signal,
        known,
      );
    }
    const duration = video.duration;
    const width = video.videoWidth;
    const height = video.videoHeight;
    let shownAt = -1;

    // One seek at a time: a second one started while the first waits would take its events.
    let queue: Promise<unknown> = Promise.resolve();
    const seek = (time: number, seekSignal?: AbortSignal): Promise<number> => {
      const next = queue.then(
        () => seekNow(time, seekSignal),
        () => seekNow(time, seekSignal),
      );
      queue = next.catch(() => undefined);
      return next;
    };

    const seekNow = async (time: number, seekSignal?: AbortSignal): Promise<number> => {
      const target = clampTime(time, duration);
      seekSignal?.throwIfAborted();
      if (shownAt === target && video.readyState >= HAVE_CURRENT_DATA) return target;
      const failure = () =>
        new ToolError(s.seekFailed(formatTimecode(target, 3)), { detail: s.seekFailedDetail });
      let presented = false;
      let frameHandle: number | null = null;
      if (video.requestVideoFrameCallback) {
        frameHandle = video.requestVideoFrameCallback(() => {
          presented = true;
        });
      }
      const alreadyThere = Math.abs(video.currentTime - target) < 1e-6 && !video.seeking;
      const sought = alreadyThere
        ? null
        : waitFor(env, video, ['seeked'], timeoutMs, failure, seekSignal);
      if (!alreadyThere) video.currentTime = target;
      try {
        if (sought) await sought;
        if (video.readyState < HAVE_CURRENT_DATA) {
          await waitFor(
            env,
            video,
            ['loadeddata', 'canplay'],
            timeoutMs,
            failure,
            seekSignal,
            () => video.readyState >= HAVE_CURRENT_DATA,
          );
        }
        // The frame callback says the new frame is on show. Where there is none, or it does not
        // come (a seek to the frame already showing presents nothing new), two paints do.
        for (let paint = 0; paint < 2 && !presented; paint += 1) await env.nextPaint();
      } finally {
        if (frameHandle !== null && !presented) video.cancelVideoFrameCallback?.(frameHandle);
      }
      seekSignal?.throwIfAborted();
      shownAt = target;
      return target;
    };

    const draw = (context: Context2d, x: number, y: number, w: number, h: number) =>
      env.draw(context, video, x, y, w, h);

    const opened: OpenedVideo = {
      duration,
      width,
      height,
      seek,
      draw,
      async frameAt(time, frameOptions = {}) {
        await seek(time, frameOptions.signal);
        const w = frameOptions.width ?? width;
        const h = frameOptions.height ?? height;
        const canvas = env.createCanvas(w, h);
        try {
          draw(env.context(canvas), 0, 0, w, h);
          return canvas;
        } catch (error) {
          releaseCanvas(canvas);
          throw error;
        }
      },
      async *frames(times, framesOptions = {}) {
        const w = framesOptions.width ?? width;
        const h = framesOptions.height ?? height;
        const canvas = env.createCanvas(w, h);
        try {
          const context = env.context(canvas);
          for (const [index, time] of times.entries()) {
            const shown = await seek(time, framesOptions.signal);
            context.clearRect(0, 0, w, h);
            draw(context, 0, 0, w, h);
            yield { index, time: shown, canvas };
            framesOptions.onProgress?.((index + 1) / times.length);
          }
        } finally {
          releaseCanvas(canvas);
        }
      },
      close,
    };
    return opened;
  } catch (error) {
    close();
    throw error;
  }
}
