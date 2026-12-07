'use client';

import { abortError, ToolError } from '@/lib/errors';
import { canvasToBlob, maxCanvasPixels, readBytes, releaseCanvas } from '@/lib/files';
import { openPdf } from '@/lib/vendor/pdfjs';
import { FileConverterShell } from '@/shells';
import { encoderQuality, FORMATS, pageFileName, pixelSize, scaleForDpi } from './logic';
import { s } from './strings';
import { fields } from './options';

export default function PdfToImages() {
  return (
    <FileConverterShell
      fields={fields}
      thumbnails
      actionLabel={s.convertToImages}
      zipName="pdf-pages.zip"
      dropTitle={s.dropAPdfHere}
      headline={({ outputs, options }) =>
        s.pagesSaved(outputs.length, FORMATS[options.format].extension.toUpperCase())
      }
      convert={async (file, options, { signal, progress }) => {
        progress(null, s.loadingPdfEngine);
        // pdf.js and its worker are fetched here, on first use.
        const pdf = await openPdf(await readBytes(file));
        try {
          const dpi = Number(options.dpi);
          const areaLimit = maxCanvasPixels();
          const outputs = [];
          for (let number = 1; number <= pdf.numPages; number += 1) {
            signal.throwIfAborted();
            progress((number - 1) / pdf.numPages, s.pageOf(number, pdf.numPages));
            const page = await pdf.getPage(number);
            let canvas: HTMLCanvasElement | null = null;
            try {
              const viewport = page.getViewport({ scale: scaleForDpi(dpi) });
              const base = page.getViewport({ scale: 1 });
              const size = pixelSize(base.width, base.height, dpi, areaLimit);

              canvas = document.createElement('canvas');
              canvas.width = size.width;
              canvas.height = size.height;
              const context = canvas.getContext('2d');
              if (!context) throw new ToolError(s.thisBrowserCouldNot);
              // PDF pages have no background of their own; paper is white.
              context.fillStyle = '#ffffff';
              context.fillRect(0, 0, canvas.width, canvas.height);
              signal.throwIfAborted();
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

              const format = FORMATS[options.format];
              outputs.push({
                name: pageFileName(file.name, number, pdf.numPages, options.format),
                blob: await canvasToBlob(
                  canvas,
                  format.mime,
                  encoderQuality(options.format, options.quality),
                ),
              });
            } finally {
              // Release the pixel buffer and PDF page resources even on abort or error.
              releaseCanvas(canvas);
              page.cleanup();
            }
          }
          return outputs;
        } finally {
          await pdf.loadingTask.destroy();
        }
      }}
    />
  );
}
