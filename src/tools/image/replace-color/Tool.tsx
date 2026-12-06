'use client';

import { supportedEncodeTypes } from '@/engines/image-canvas';
import {
  effectOutputName,
  effectOutputType,
  encodePixels,
  extensionFor,
  imageFacts,
  readPixels,
} from '@/engines/pixel-effects';
import { createWorkerClient, transfer } from '@/lib/worker';
import { FileConverterShell } from '@/shells';
import { fields } from './options';
import type { ReplaceWorkerApi } from './replace.worker';
import { s } from './strings';

const worker = createWorkerClient<ReplaceWorkerApi>(
  () => new Worker(new URL('./replace.worker.ts', import.meta.url), { type: 'module' }),
);

async function describe(file: File) {
  const facts = await imageFacts(file);
  return facts.animated
    ? s.dimensionsAnimated(facts.width, facts.height)
    : s.dimensions(facts.width, facts.height);
}

export default function ReplaceColor() {
  return (
    <FileConverterShell
      fields={fields}
      thumbnails
      actionLabel={s.action}
      zipName="recolored-images.zip"
      dropTitle={s.dropImages}
      dropHint={s.dropHint}
      describe={describe}
      convert={async (file, options, { signal, progress }) => {
        // The replacing runs in the worker; the page loads the checks and names it needs
        // from logic.ts (and the pixel engines it imports) with the first image.
        const { assertMatched, KEEP_FORMAT, settingsOf, SUFFIX } = await import('./logic');
        const settings = settingsOf(options);
        const { pixels, format } = await readPixels(file, signal);
        const type = effectOutputType(format, await supportedEncodeTypes(), KEEP_FORMAT);
        signal.throwIfAborted();
        progress(null, s.working);
        const result = await worker.run(
          (api) => api.replace(transfer(pixels, [pixels.data.buffer]), settings),
          signal,
        );
        assertMatched(result.matched, options.from);
        signal.throwIfAborted();
        const blob = await encodePixels(result.pixels, type);
        return { name: effectOutputName(file.name, SUFFIX, extensionFor(type)), blob };
      }}
    />
  );
}
