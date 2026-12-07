import {
  encodeCanvas,
  releaseCanvas,
  supportedEncodeTypes,
  type EncodeType,
} from '@/engines/image-canvas';
import { context2d, createCanvas } from '@/lib/files';
import { createWorkerClient, transfer, workerCallback } from '@/lib/worker';
import type { Effect } from './effects';
import type { EffectsWorkerApi } from './effects.worker';
import { checkColor, type Halftone, type HalftoneOptions } from './halftone';
import { encodePixels, imageFacts, readPixels, type ReadImage } from './io';
import { EFFECT_MAX_PIXELS, EFFECT_QUALITY } from './limits';
import { effectOutputType, extensionFor } from './output';

export { EFFECT_MAX_PIXELS, EFFECT_QUALITY, encodePixels, imageFacts, readPixels, type ReadImage };

const worker = createWorkerClient<EffectsWorkerApi>(
  () => new Worker(new URL('./effects.worker.ts', import.meta.url), { type: 'module' }),
);

export type EffectJob = {
  signal?: AbortSignal;
  progress?: (fraction: number) => void;
};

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
