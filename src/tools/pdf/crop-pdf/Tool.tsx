'use client';

import type { Sides } from '@/engines/pdf-page-geometry';
import { abortError, ToolError } from '@/lib/errors';
import { bytesToBlob, readBytes, releaseCanvas } from '@/lib/files';
import { openPdf } from '@/lib/vendor/pdfjs';
import { FileConverterShell } from '@/shells';
import {
  contentBounds,
  countPages,
  cropPdf,
  paddingPoints,
  scanScale,
  trimsFromBounds,
} from './logic';
import { fields, type Options } from './options';
import { s } from './strings';

type Hooks = { signal: AbortSignal; progress: (fraction: number | null, label?: string) => void };

/** Renders each page small and finds where its content is, as amounts to trim. */
async function findContent(
  data: Uint8Array,
  options: Options,
  { signal, progress }: Hooks,
): Promise<(Sides | null)[]> {
  signal.throwIfAborted();
  const padding = paddingPoints(options);
  progress(null, s.loadingEngine);
  // pdf.js takes ownership of the buffer it is given, so it gets a copy.
  const pdf = await openPdf(data.slice());
  const canvas = document.createElement('canvas');
  try {
    signal.throwIfAborted();
    const context = canvas.getContext('2d', { willReadFrequently: true });
    if (!context) throw new ToolError(s.noCanvas);
    const found: (Sides | null)[] = [];
    for (let number = 1; number <= pdf.numPages; number += 1) {
      signal.throwIfAborted();
      progress((number - 1) / pdf.numPages, s.scanning(number, pdf.numPages));
      const page = await pdf.getPage(number);
      try {
        signal.throwIfAborted();
        const shown = page.getViewport({ scale: 1 });
        const viewport = page.getViewport({ scale: scanScale(shown) });
        canvas.width = Math.max(1, Math.floor(viewport.width));
        canvas.height = Math.max(1, Math.floor(viewport.height));
        // PDF pages have no background of their own; paper is white.
        context.fillStyle = '#ffffff';
        context.fillRect(0, 0, canvas.width, canvas.height);
        const task = page.render({ canvas, canvasContext: context, viewport });
        const stop = () => task.cancel();
        signal.addEventListener('abort', stop, { once: true });
        try {
          await task.promise;
        } catch (error) {
          if (signal.aborted) throw abortError();
          throw error;
        } finally {
          signal.removeEventListener('abort', stop);
        }
        signal.throwIfAborted();
        const image = context.getImageData(0, 0, canvas.width, canvas.height);
        const bounds = contentBounds(image.data, canvas.width, canvas.height, options.tolerance);
        found.push(bounds ? trimsFromBounds(bounds, canvas, shown, padding) : null);
      } finally {
        page.cleanup();
      }
    }
    return found;
  } finally {
    releaseCanvas(canvas);
    await pdf.loadingTask.destroy();
  }
}

export default function CropPdf() {
  return (
    <FileConverterShell
      fields={fields}
      actionLabel={s.action}
      zipName={s.zipName}
      dropTitle={s.dropTitle}
      describe={async (file) => s.pageCount(await countPages(await readBytes(file)))}
      convert={async (file, options, { signal, progress }) => {
        progress(null, s.reading);
        const data = await readBytes(file);
        signal.throwIfAborted();
        const found =
          options.mode === 'auto' ? await findContent(data, options, { signal, progress }) : null;
        signal.throwIfAborted();
        progress(null, s.cropping);
        const output = await cropPdf(data, file.name, options, found, { signal });
        return { name: output.name, blob: bytesToBlob(output.data, 'application/pdf') };
      }}
    />
  );
}
