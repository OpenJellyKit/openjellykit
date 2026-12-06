/**
 * For browser tests: opens a video file in a `<video>` on the page under test and reads what a
 * person would see. Pass it to `page.evaluate`; it uses nothing from outside itself.
 */

export type VideoProbe =
  | { canPlay: false }
  | {
      canPlay: true;
      /** Seconds, as the element reports once the file is read (a missing length is found). */
      duration: number;
      /** What the element said before anything was played: Infinity for a file with no length. */
      reportedDuration: number;
      width: number;
      height: number;
      /** RGB of the frame halfway through, at each point given as fractions of the picture. */
      samples: [number, number, number][];
    };

export async function probeVideoInPage(input: {
  base64: string;
  type: string;
  points: [number, number][];
}): Promise<VideoProbe> {
  const video = document.createElement('video');
  if (video.canPlayType(input.type) === '') return { canPlay: false };
  const binary = atob(input.base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  const url = URL.createObjectURL(new Blob([bytes], { type: input.type.split(';')[0] }));
  const happens = (name: string) =>
    new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`no ${name} in 20 s`)), 20_000);
      video.addEventListener(
        name,
        () => {
          clearTimeout(timer);
          resolve();
        },
        { once: true },
      );
      video.addEventListener(
        'error',
        () => {
          clearTimeout(timer);
          reject(new Error(`media error ${video.error?.code ?? '?'}`));
        },
        { once: true },
      );
    });
  try {
    video.muted = true;
    video.playsInline = true;
    video.preload = 'auto';
    // In the document: a browser may not paint the frames of a detached element, and a canvas
    // drawn from it then reads black.
    video.setAttribute('aria-hidden', 'true');
    video.style.cssText =
      'position:fixed;left:0;top:0;width:64px;height:64px;opacity:0.01;pointer-events:none';
    document.body.append(video);
    const loaded = happens('loadeddata');
    video.src = url;
    await loaded;
    const reportedDuration = video.duration;
    let duration = reportedDuration;
    if (!Number.isFinite(duration)) {
      const end = happens('seeked');
      video.currentTime = 1e6;
      await end;
      duration = video.duration;
    }
    const target = duration / 2;
    // A browser can say the seek is done before the frame it lands on can be drawn (WebKit then
    // hands a canvas the first frame): where it can tell when a frame near the target is shown,
    // wait for that, for at most two seconds.
    const shown = new Promise<void>((resolve) => {
      if (typeof video.requestVideoFrameCallback !== 'function') return resolve();
      const timer = setTimeout(resolve, 2000);
      const check = (_: number, frame: VideoFrameCallbackMetadata) => {
        if (Math.abs(frame.mediaTime - target) <= 0.25) {
          clearTimeout(timer);
          resolve();
        } else video.requestVideoFrameCallback(check);
      };
      video.requestVideoFrameCallback(check);
    });
    const middle = happens('seeked');
    video.currentTime = target;
    await middle;
    await shown;
    await new Promise((resolve) => requestAnimationFrame(() => resolve(null)));
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const context = canvas.getContext('2d', { willReadFrequently: true });
    if (!context) throw new Error('no canvas');
    context.drawImage(video, 0, 0);
    const samples = input.points.map(([fx, fy]) => {
      const x = Math.min(canvas.width - 1, Math.round(fx * canvas.width));
      const y = Math.min(canvas.height - 1, Math.round(fy * canvas.height));
      const [r = 0, g = 0, b = 0] = context.getImageData(x, y, 1, 1).data;
      return [r, g, b] as [number, number, number];
    });
    return {
      canPlay: true,
      duration,
      reportedDuration,
      width: video.videoWidth,
      height: video.videoHeight,
      samples,
    };
  } finally {
    video.remove();
    video.removeAttribute('src');
    video.load();
    URL.revokeObjectURL(url);
  }
}
