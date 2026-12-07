'use client';

import { decodeBitmap, maxCanvasPixels } from '@/engines/image-canvas';
import { isAbortError } from '@/lib/errors';
import { createWorkerClient, transfer } from '@/lib/worker';
import { VisualShell } from '@/shells';
import type { EffectsWorkerApi } from './effects.worker';
import { checkPictureSize, effectFor, fileName, MAIN_THREAD_PIXELS, type Pixels } from './logic';
import { fields, type Options } from './options';
import { s } from './strings';

const worker = createWorkerClient<EffectsWorkerApi>(
  () => new Worker(new URL('./effects.worker.ts', import.meta.url), { type: 'module' }),
);

// Only the newest paint may write to the canvas; an older one still in the worker is stopped.
let latest = 0;
let running: AbortController | null = null;

async function paint(
  context: CanvasRenderingContext2D,
  values: Options,
  source: ImageBitmap,
): Promise<void> {
  const ticket = ++latest;
  running?.abort();
  running = null;
  const { width, height } = source;
  checkPictureSize({ width, height }, maxCanvasPixels());
  context.drawImage(source, 0, 0, width, height);
  const image = context.getImageData(0, 0, width, height);
  const effect = effectFor(values);
  const pixels: Pixels = { data: image.data, width, height };
  if (width * height <= MAIN_THREAD_PIXELS) {
    const { runEffect } = await import('./run');
    if (ticket !== latest) return;
    const result = runEffect(pixels, effect);
    context.putImageData(new ImageData(result.data, width, height), 0, 0);
    return;
  }
  // Until the worker answers, show nothing rather than the untouched picture, so a download
  // started meanwhile cannot pass the original off as the result.
  context.clearRect(0, 0, width, height);
  const controller = new AbortController();
  running = controller;
  let result: Pixels;
  try {
    result = await worker.run(
      (api) => api.apply(transfer(pixels, [pixels.data.buffer]), effect),
      controller.signal,
    );
  } catch (error) {
    if (ticket !== latest && isAbortError(error)) return;
    throw error;
  } finally {
    if (running === controller) running = null;
  }
  if (ticket !== latest) return;
  context.putImageData(new ImageData(new Uint8ClampedArray(result.data), width, height), 0, 0);
}

export default function ImageEffects() {
  return (
    <VisualShell
      fields={fields}
      source={{ decode: decodeBitmap, title: s.chooseAnImage, hint: s.chooseHint }}
      canvas={{
        size: (_values, source) => source ?? { width: 1, height: 1 },
        filename: fileName,
        formats: ['png', 'jpeg', 'webp'],
        alt: (values) =>
          s.alt(fields.effect.options.find((o) => o.value === values.effect)?.label ?? ''),
        // Every paint reads the picture back to apply the effect.
        readsPixels: true,
        draw: async (context, values, { source }) => {
          if (source) await paint(context, values, source);
        },
      }}
    />
  );
}
