import { ToolError } from '@/lib/errors';
import { s } from './strings';

/*
 * A frame of a video is taken by letting the browser's own player seek to it and drawing the
 * paused player onto a canvas. Nothing is decoded by this tool itself, so what opens is what
 * the browser can play: MP4 (H.264) everywhere, WebM outside older Safari, HEVC MOV mainly in
 * Safari. A file the player rejects ends in a plain message, never a black frame.
 */

const OPEN_TIMEOUT_MS = 20_000;
const SEEK_TIMEOUT_MS = 15_000;

export type OpenedVideo = {
  video: HTMLVideoElement;
  width: number;
  height: number;
  /** Seconds; not finite for a stream whose length the file does not state. */
  duration: number;
  close: () => void;
};

/** Resolves on the first of `ready`, rejects on `failed`, on the time limit or on abort. */
function waitFor(
  video: HTMLVideoElement,
  ready: readonly string[],
  failed: ToolError,
  timeoutMs: number,
  signal: AbortSignal,
): Promise<void> {
  return new Promise((resolve, reject) => {
    const cleanup = () => {
      clearTimeout(timer);
      for (const name of ready) video.removeEventListener(name, onReady);
      video.removeEventListener('error', onError);
      signal.removeEventListener('abort', onAbort);
    };
    const onReady = () => {
      cleanup();
      resolve();
    };
    const onError = () => {
      cleanup();
      reject(failed);
    };
    const onAbort = () => {
      cleanup();
      reject(signal.reason);
    };
    const timer = setTimeout(() => {
      cleanup();
      reject(new ToolError(s.tookTooLong));
    }, timeoutMs);
    for (const name of ready) video.addEventListener(name, onReady);
    video.addEventListener('error', onError);
    signal.addEventListener('abort', onAbort);
  });
}

/** Opens a video file in a detached, muted player and waits until its size is known. */
export async function openVideo(file: File, signal: AbortSignal): Promise<OpenedVideo> {
  signal.throwIfAborted();
  const video = document.createElement('video');
  const url = URL.createObjectURL(file);
  const close = () => {
    video.removeAttribute('src');
    video.load();
    URL.revokeObjectURL(url);
  };
  video.muted = true;
  video.playsInline = true;
  video.preload = 'auto';
  try {
    const loaded = waitFor(
      video,
      ['loadedmetadata'],
      new ToolError(s.cannotPlay),
      OPEN_TIMEOUT_MS,
      signal,
    );
    video.src = url;
    await loaded;
    if (!video.videoWidth || !video.videoHeight) throw new ToolError(s.noPicture);
    return {
      video,
      width: video.videoWidth,
      height: video.videoHeight,
      duration: video.duration,
      close,
    };
  } catch (error) {
    close();
    throw error;
  }
}

/** Moves the player to `time` and waits until that frame can be drawn. */
export async function seekVideo(
  video: HTMLVideoElement,
  time: number,
  signal: AbortSignal,
): Promise<void> {
  signal.throwIfAborted();
  const failed = new ToolError(s.cannotPlay);
  const HAVE_CURRENT_DATA = 2;
  const unloaded = video.readyState < HAVE_CURRENT_DATA;
  // Asking for the time the player is already at fires no `seeked` in some browsers, and a
  // player that has loaded nothing yet (iOS) loads only when asked to seek: nudge it.
  const target = unloaded && Math.abs(video.currentTime - time) <= 0.001 ? time + 0.001 : time;
  if (Math.abs(video.currentTime - target) > 0.001) {
    const seeked = waitFor(video, ['seeked'], failed, SEEK_TIMEOUT_MS, signal);
    video.currentTime = target;
    await seeked;
  }
  if (video.readyState < HAVE_CURRENT_DATA) {
    await waitFor(video, ['loadeddata', 'canplay'], failed, SEEK_TIMEOUT_MS, signal);
  }
}
