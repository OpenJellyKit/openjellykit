/**
 * Making the slideshow in the browser: pictures decoded one or two at a time (each drawn once at
 * the video's size, then let go), music fitted to the length, frames handed to the engine.
 */
import { decodeBitmap } from '@/engines/image-canvas';
import { fitSoundtrack, renderVideo, type RenderResult } from '@/engines/video-render';
import { canRetry, isAbortError, isToolError, ToolError } from '@/lib/errors';
import {
  FADE_OUT_SECONDS,
  checkMusicLength,
  layersAt,
  neededAt,
  placeImage,
  planSlideshow,
} from './logic';
import type { Options } from './options';
import { s } from './strings';

export type SlideshowContext = {
  signal: AbortSignal;
  onStage: (stage: 'music' | 'encode' | 'record', seconds: number) => void;
  onProgress: (fraction: number) => void;
};

/** One picture drawn at the frame's size, background and fit applied. */
async function drawCard(
  file: File,
  width: number,
  height: number,
  options: Options,
  signal: AbortSignal,
): Promise<HTMLCanvasElement> {
  signal.throwIfAborted();
  let bitmap: ImageBitmap;
  try {
    bitmap = await decodeBitmap(file, { signal });
  } catch (error) {
    if (isAbortError(error) || signal.aborted) throw error;
    // The HEIF engine's first download, attempted offline: say so, with Try again.
    if (canRetry(error)) throw error;
    throw new ToolError(s.unreadable(file.name), {
      detail: isToolError(error) ? error.message : undefined,
      cause: error,
    });
  }
  try {
    signal.throwIfAborted();
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext('2d', { alpha: false });
    if (!context) throw new ToolError(s.unreadable(file.name));
    context.fillStyle = options.background;
    context.fillRect(0, 0, width, height);
    context.imageSmoothingQuality = 'high';
    const at = placeImage(bitmap.width, bitmap.height, width, height, options.fit);
    context.drawImage(bitmap, at.sx, at.sy, at.sw, at.sh, at.dx, at.dy, at.dw, at.dh);
    return canvas;
  } finally {
    bitmap.close();
  }
}

export async function makeSlideshow(
  images: readonly File[],
  music: File | null,
  options: Options,
  context: SlideshowContext,
): Promise<RenderResult> {
  const { signal } = context;
  const plan = planSlideshow(images.length, options, Boolean(music));
  let sound = null;
  if (music) {
    context.onStage('music', plan.seconds);
    const { decodeAudio, probeDuration } = await import('@/engines/audio-buffer');
    const hinted = await probeDuration(music);
    signal.throwIfAborted();
    checkMusicLength(hinted);
    const decoded = await decodeAudio(music, { signal, expectedSeconds: hinted });
    signal.throwIfAborted();
    checkMusicLength((decoded.channels[0]?.length ?? 0) / decoded.sampleRate);
    sound = fitSoundtrack(decoded, plan.seconds, {
      mode: options.musicFit,
      fadeOut: FADE_OUT_SECONDS,
    });
  }

  const cards = new Map<number, Promise<HTMLCanvasElement>>();
  const card = (index: number) => {
    let found = cards.get(index);
    if (!found) {
      const file = images[index];
      if (!file) throw new RangeError('image');
      found = drawCard(file, plan.width, plan.height, options, signal);
      cards.set(index, found);
    }
    return found;
  };
  const release = (index: number) => {
    const found = cards.get(index);
    cards.delete(index);
    void found
      ?.then((canvas) => {
        canvas.width = 0;
        canvas.height = 0;
      })
      .catch(() => undefined);
  };

  try {
    return await renderVideo({
      width: plan.width,
      height: plan.height,
      frameRate: plan.frameRate,
      seconds: plan.seconds,
      sound,
      container: options.format,
      quality: options.quality,
      maxSeconds: plan.seconds + 1,
      signal,
      onProgress: context.onProgress,
      onStart: ({ method, seconds }) => context.onStage(method, seconds),
      draw: async (frame, time) => {
        const needed = neededAt(time, images.length, options);
        for (const index of [...cards.keys()]) if (!needed.includes(index)) release(index);
        const layers = layersAt(time, images.length, options, plan.width);
        const drawn = await Promise.all(layers.map((layer) => card(layer.index)));
        // Start decoding the next picture while this one is shown.
        for (const index of needed) void card(index).catch(() => undefined);
        frame.globalAlpha = 1;
        frame.fillStyle = options.background;
        frame.fillRect(0, 0, plan.width, plan.height);
        layers.forEach((layer, i) => {
          frame.globalAlpha = layer.alpha;
          frame.drawImage(drawn[i] as HTMLCanvasElement, layer.x, 0);
        });
      },
    });
  } finally {
    for (const index of [...cards.keys()]) release(index);
  }
}
