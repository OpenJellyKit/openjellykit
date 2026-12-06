'use client';

import { supportedEncodeTypes } from '@/engines/image-canvas';
import { ToolError } from '@/lib/errors';
import { canvasToBlob, readBytes, type OutputFile } from '@/lib/files';
import { openPdf } from '@/lib/vendor/pdfjs';
import { FileConverterShell } from '@/shells';
import { Notice } from '@/ui';
import { useEncodeTypes } from '@/ui/image-formats';
import {
  chooseFormat,
  FORMAT_INFO,
  pageImageName,
  pagePixels,
  scaleForDpi,
  webpQuality,
} from './logic';
import { fields } from './options';
import { s } from './strings';

/** Whether this browser's canvas really writes WebP; some quietly write PNG instead. */
async function canWriteWebp(): Promise<boolean> {
  return (await supportedEncodeTypes()).includes('image/webp');
}

export default function PdfToWebp() {
  const writable = useEncodeTypes();
  return (
    <div className="flex flex-col gap-4">
      {writable && !writable.includes('image/webp') ? (
        <Notice tone="info">{s.noWebpHere}</Notice>
      ) : null}
      <FileConverterShell
        fields={fields}
        thumbnails
        actionLabel={s.action}
        zipName="pdf-pages-webp.zip"
        dropTitle={s.dropTitle}
        convert={async (file, options, { signal, progress }) => {
          const format = chooseFormat(await canWriteWebp(), options.fallback);
          const { mime } = FORMAT_INFO[format];
          progress(null, s.loadingEngine);
          // pdf.js and its worker are fetched here, on first use.
          const pdf = await openPdf(await readBytes(file));
          try {
            const dpi = Number(options.dpi);
            const outputs: OutputFile[] = [];
            for (let number = 1; number <= pdf.numPages; number += 1) {
              signal.throwIfAborted();
              progress((number - 1) / pdf.numPages, s.pageOf(number, pdf.numPages));
              const page = await pdf.getPage(number);
              const base = page.getViewport({ scale: 1 });
              const size = pagePixels(number, base.width, base.height, dpi);
              const canvas = document.createElement('canvas');
              canvas.width = size.width;
              canvas.height = size.height;
              try {
                const context = canvas.getContext('2d');
                if (!context) throw new ToolError(s.noCanvas);
                // A PDF page has no background of its own; paper is white.
                context.fillStyle = '#ffffff';
                context.fillRect(0, 0, size.width, size.height);
                const viewport = page.getViewport({ scale: scaleForDpi(dpi) });
                await page.render({ canvas, canvasContext: context, viewport }).promise;
                outputs.push({
                  name: pageImageName(file.name, number, pdf.numPages, format),
                  blob: await canvasToBlob(
                    canvas,
                    mime,
                    format === 'webp' ? webpQuality(options.quality) : undefined,
                  ),
                });
              } finally {
                page.cleanup();
                // Release the pixels at once; large pages add up quickly.
                canvas.width = 0;
                canvas.height = 0;
              }
            }
            return outputs;
          } finally {
            await pdf.loadingTask.destroy();
          }
        }}
      />
    </div>
  );
}
