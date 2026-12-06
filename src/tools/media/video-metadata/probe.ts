import type { BrowserReport } from './logic';

/** How long the browser gets to say whether it can open the file. */
const PROBE_TIMEOUT_MS = 6000;

/**
 * Asks this browser about the file: a muted `<video>` element, never attached to the page, loads
 * only the metadata from a local object URL. Nothing is played or sent anywhere. Safari on iPhone
 * may not load anything without a tap, so silence is reported as no answer, not as a failure.
 */
export async function probeInBrowser(
  file: Blob,
  type: string | null,
  signal: AbortSignal,
): Promise<BrowserReport> {
  if (typeof document === 'undefined' || typeof URL.createObjectURL !== 'function') {
    return { playback: { status: 'unavailable' }, codecSupport: null };
  }
  const video = document.createElement('video');
  let codecSupport: BrowserReport['codecSupport'] = null;
  // A browser that does not know the container type at all (Chrome and video/quicktime) says no
  // to every codec list in it, even for files it plays; that no says nothing about the codecs.
  const container = type?.split(';')[0]?.trim() ?? '';
  if (type && video.canPlayType(container) !== '') {
    const answer = video.canPlayType(type);
    codecSupport = answer === 'probably' ? 'probably' : answer === 'maybe' ? 'maybe' : 'no';
  }
  video.muted = true;
  video.preload = 'metadata';
  video.playsInline = true;
  const url = URL.createObjectURL(file);

  try {
    signal.throwIfAborted();
    const playback = await new Promise<BrowserReport['playback']>((resolve, reject) => {
      const finish = (result: BrowserReport['playback']) => {
        cleanup();
        resolve(result);
      };
      const onMetadata = () => {
        const duration = video.duration;
        finish({
          status: 'plays',
          durationSeconds: Number.isFinite(duration) && duration > 0 ? duration : null,
          width: video.videoWidth,
          height: video.videoHeight,
        });
      };
      const onError = () => finish({ status: 'refused' });
      const onAbort = () => {
        cleanup();
        reject(signal.reason);
      };
      const cleanup = () => {
        clearTimeout(timer);
        video.removeEventListener('loadedmetadata', onMetadata);
        video.removeEventListener('error', onError);
        signal.removeEventListener('abort', onAbort);
      };
      // Every handler runs after this line, so `timer` is always set when cleanup reads it.
      const timer = setTimeout(() => finish({ status: 'no-answer' }), PROBE_TIMEOUT_MS);
      video.addEventListener('loadedmetadata', onMetadata);
      video.addEventListener('error', onError);
      signal.addEventListener('abort', onAbort);
      video.src = url;
    });
    return { playback, codecSupport };
  } finally {
    video.removeAttribute('src');
    video.load();
    URL.revokeObjectURL(url);
  }
}
