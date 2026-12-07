'use client';

import { decodeBitmap, maxCanvasPixels } from '@/engines/image-canvas';
import { createWorkerClient, transfer } from '@/lib/worker';
import { VisualShell } from '@/shells';
import type { EffectsWorkerApi } from './effects.worker';
import { checkPictureSize, effectFor, fileName, MAIN_THREAD_PIXELS, type Pixels } from './logic';
import { fields, type Options } from './options';
import { s } from './strings';

const worker = createWorkerClient<EffectsWorkerApi>(
  () => new Worker(new URL('./effects.worker.ts', import.meta.url), { type: 'module' }),
);

// Only the newest paint may write to the canvas.
let latest = 0;

async function paint(
  context: CanvasRenderingContext2D,
  values: Options,
  source: ImageBitmap,
  signal?: AbortSignal,
): Promise<void> {
  const ticket = ++latest;
  const { width, height } = source;
  checkPictureSize({ width, height }, maxCanvasPixels());
  context.drawImage(source, 0, 0, width, height);
  const image = context.getImageData(0, 0, width, height);
  const effect = effectFor(values);
  const pixels: Pixels = { data: image.data, width, height };
  if (width * height <= MAIN_THREAD_PIXELS) {
    const { runEffect } = await import('./run');
    if (signal?.aborted || ticket !== latest) return;
    const result = runEffect(pixels, effect);
    context.putImageData(new ImageData(result.data, width, height), 0, 0);
    return;
  }
  // Until the worker answers, show nothing rather than the untouched picture, so a download
  // started meanwhile cannot pass the original off as the result.
  context.clearRect(0, 0, width, height);
  const result = await worker.run(
    (api) => api.apply(transfer(pixels, [pixels.data.buffer]), effect),
    signal,
  );
  if (signal?.aborted || ticket !== latest) return;
  context.putImageData(new ImageData(result.data, width, height), 0, 0);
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
        draw: async (context, values, { source, signal }) => {
          if (source) await paint(context, values, source, signal);
        },
      }}
    />
  );
}
