import {
  decodeImage,
  encodeCanvas,
  ENCODE_INFO,
  maxCanvasPixels,
  oneAtATime,
  releaseCanvas,
  renderToCanvas,
  supportedEncodeTypes,
  type EncodeType,
  type ImageFormat,
} from '@/engines/image-canvas';
import { context2d, createCanvas, type CanvasLike } from '@/lib/files';
import { createWorkerClient, transfer, workerCallback } from '@/lib/worker';
import type { Effect } from './effects';
import type { EffectsWorkerApi } from './effects.worker';
import { checkColor, type Halftone, type HalftoneOptions } from './halftone';
import { effectOutputType, extensionFor } from './output';
import { flatten, type Pixels } from './pixels';

/**
 * Most pixels an effect takes (40 MP, a 7,700 × 5,200 photo). The pixels, their result and the
 * working planes all sit in memory at once; past this a phone runs out.
 */
export const EFFECT_MAX_PIXELS = 40_000_000;

/** Quality for re-encoding JPEG, WebP and AVIF results: high, so the effect is what changes. */
export const EFFECT_QUALITY = 92;

const worker = createWorkerClient<EffectsWorkerApi>(
  () => new Worker(new URL('./effects.worker.ts', import.meta.url), { type: 'module' }),
);

export type EffectJob = {
  signal?: AbortSignal;
  progress?: (fraction: number) => void;
};

export type ReadImage = { pixels: Pixels; format: ImageFormat | null; animated: boolean };

/** Decodes the first frame, upright, into straight RGBA. */
export async function readPixels(blob: Blob, signal?: AbortSignal): Promise<ReadImage> {
  const image = await decodeImage(blob, {
    signal,
    maxPixels: Math.min(EFFECT_MAX_PIXELS, maxCanvasPixels()),
  });
  let canvas: CanvasLike | null = null;
  try {
    canvas = renderToCanvas(image.bitmap);
    const data = context2d(canvas).getImageData(0, 0, canvas.width, canvas.height).data;
    return {
      pixels: { data, width: canvas.width, height: canvas.height },
      format: image.format,
      animated: image.animated,
    };
  } finally {
    if (canvas) releaseCanvas(canvas);
    image.close();
  }
}

/** Encodes pixels, flattening onto white for a format with no transparency. */
export async function encodePixels(pixels: Pixels, type: EncodeType): Promise<Blob> {
  const ready = ENCODE_INFO[type].alpha ? pixels : flatten(pixels, [255, 255, 255]);
  const canvas = createCanvas(ready.width, ready.height);
  try {
    context2d(canvas).putImageData(new ImageData(ready.data, ready.width, ready.height), 0, 0);
    return await encodeCanvas(canvas, { type, quality: EFFECT_QUALITY });
  } finally {
    releaseCanvas(canvas);
  }
}

/** Width, height and whether it moves: for a shell's `describe`, one file at a time. */
export const imageFacts = oneAtATime(async (file: Blob) => {
  const image = await decodeImage(file);
  image.close();
  return { width: image.width, height: image.height, animated: image.animated };
});

export type EffectFile = { blob: Blob; type: EncodeType; extension: string };

/**
 * Decode, apply one effect in a worker, encode. `keepFormat` saves in the input's format where
 * the browser writes it; false always saves PNG. Aborting the signal stops the worker at once.
 */
export async function applyEffectToFile(
  file: Blob,
  effect: Effect,
  options: EffectJob & { keepFormat: boolean },
): Promise<EffectFile> {
  const { signal, progress } = options;
  const { pixels, format } = await readPixels(file, signal);
  const type = effectOutputType(format, await supportedEncodeTypes(), options.keepFormat);
  signal?.throwIfAborted();
  const out = await worker.run(
    (api) =>
      api.apply(
        transfer(pixels, [pixels.data.buffer]),
        effect,
        progress ? workerCallback(progress) : undefined,
      ),
    signal,
  );
  signal?.throwIfAborted();
  return { blob: await encodePixels(out, type), type, extension: extensionFor(type) };
}

const DOTS_PER_SLICE = 20_000;

const nextTask = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

/** Draws halftone dots onto a canvas in slices, so the page stays responsive and can cancel. */
async function drawHalftone(
  result: Halftone,
  colors: { ink: string; paper: string | null },
  signal?: AbortSignal,
): Promise<Blob> {
  const canvas = createCanvas(result.width, result.height);
  try {
    const context = context2d(canvas);
    if (colors.paper) {
      context.fillStyle = colors.paper;
      context.fillRect(0, 0, result.width, result.height);
    }
    context.fillStyle = colors.ink;
    const { dots, count } = result;
    for (let start = 0; start < count; start += DOTS_PER_SLICE) {
      context.beginPath();
      const end = Math.min(count, start + DOTS_PER_SLICE);
      for (let k = start; k < end; k++) {
        const x = dots[k * 3] ?? 0;
        const y = dots[k * 3 + 1] ?? 0;
        const r = dots[k * 3 + 2] ?? 0;
        context.moveTo(x + r, y);
        context.arc(x, y, r, 0, 2 * Math.PI);
      }
      context.fill();
      await nextTask();
      signal?.throwIfAborted();
    }
    return await encodeCanvas(canvas, { type: 'image/png' });
  } finally {
    releaseCanvas(canvas);
  }
}

export type HalftoneFileOptions = HalftoneOptions & {
  ink: string;
  /** Null for a transparent background. */
  paper: string | null;
  format: 'png' | 'svg';
};

/** Decode, compute the dot screen in a worker, then draw it as PNG or write it as SVG. */
export async function halftoneFile(
  file: Blob,
  options: HalftoneFileOptions,
  job: EffectJob = {},
): Promise<{ blob: Blob; extension: string }> {
  const { signal, progress } = job;
  const colors = {
    ink: checkColor(options.ink),
    paper: options.paper === null ? null : checkColor(options.paper),
  };
  const screen = { cell: options.cell, angle: options.angle };
  const { pixels } = await readPixels(file, signal);
  const callback = progress ? workerCallback(progress) : undefined;
  const moved = transfer(pixels, [pixels.data.buffer]);
  if (options.format === 'svg') {
    const svg = await worker.run((api) => api.halftoneSvg(moved, screen, colors, callback), signal);
    return { blob: new Blob([svg], { type: 'image/svg+xml' }), extension: 'svg' };
  }
  const result = await worker.run((api) => api.halftone(moved, screen, callback), signal);
  signal?.throwIfAborted();
  return { blob: await drawHalftone(result, colors, signal), extension: 'png' };
}
