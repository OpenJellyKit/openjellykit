'use client';

import { ToolError } from '@/lib/errors';
import { canvasToBlob, maxCanvasPixels, readBytes, releaseCanvas } from '@/lib/files';
import { loadPdfJs, openPdf, type PDFPageProxy } from '@/lib/vendor/pdfjs';
import { FileConverterShell } from '@/shells';
import {
  encoderQuality,
  findImageOps,
  fingerprint,
  fitsCanvas,
  flattenOnWhite,
  imageFileName,
  isDecodedImage,
  isTiny,
  MAX_AREA,
  MAX_IMAGES,
  reportFileName,
  reportText,
  toRgba,
  type DecodedImage,
} from './logic';
import { fields } from './options';
import { s } from './strings';

const IMAGE_WAIT_MS = 30_000;

/**
 * pdf.js keeps images used on several pages in the document-wide store, under
 * ids starting "g_". An image can arrive from its worker after the operator
 * list does (browsers turn it into an ImageBitmap first), so wait for it, but
 * not forever.
 */
function resolveImage(
  page: PDFPageProxy,
  id: string,
  signal: AbortSignal,
): Promise<DecodedImage | null> {
  if (signal.aborted) return Promise.resolve(null);
  const store = id.startsWith('g_') ? page.commonObjs : page.objs;
  return new Promise((resolve) => {
    let settled = false;
    const finish = (value: DecodedImage | null) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      signal.removeEventListener('abort', onAbort);
      resolve(value);
    };
    const onAbort = () => finish(null);
    const timer = setTimeout(() => finish(null), IMAGE_WAIT_MS);
    signal.addEventListener('abort', onAbort, { once: true });
    store.get(
      id,
      (value: unknown) => finish(isDecodedImage(value) ? value : null),
      () => finish(null),
    );
  });
}

function drawImage(image: DecodedImage, jpeg: boolean): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = image.width;
  canvas.height = image.height;
  try {
    const context = canvas.getContext('2d');
    if (!context) throw new ToolError(s.noCanvas);
    if (typeof ImageBitmap !== 'undefined' && image.bitmap instanceof ImageBitmap) {
      if (jpeg) {
        context.fillStyle = '#ffffff';
        context.fillRect(0, 0, canvas.width, canvas.height);
      }
      context.drawImage(image.bitmap, 0, 0);
    } else {
      const rgba = toRgba(image);
      context.putImageData(new ImageData(jpeg ? flattenOnWhite(rgba) : rgba, image.width), 0, 0);
    }
    return canvas;
  } catch (error) {
    releaseCanvas(canvas);
    throw error;
  }
}

export default function ExtractPdfImages() {
  return (
    <FileConverterShell
      fields={fields}
      actionLabel={s.action}
      zipName="pdf-images.zip"
      dropTitle={s.dropTitle}
      convert={async (file, options, { signal, progress }) => {
        progress(null, s.loadingEngine);
        const { OPS } = await loadPdfJs();
        const pdf = await openPdf(await readBytes(file));
        try {
          const outputs: { name: string; blob: Blob }[] = [];
          const notSaved: string[] = [];
          const seen = new Set<string>();
          const jpeg = options.format === 'jpeg';
          const maxArea = Math.min(MAX_AREA, maxCanvasPixels());
          let found = 0;
          pages: for (let number = 1; number <= pdf.numPages; number += 1) {
            signal.throwIfAborted();
            progress((number - 1) / pdf.numPages, s.pageOf(number, pdf.numPages));
            const page = await pdf.getPage(number);
            try {
              const list = await page.getOperatorList();
              let index = 0;
              for (const ref of findImageOps(list.fnArray, list.argsArray, OPS)) {
                signal.throwIfAborted();
                const image =
                  ref.kind === 'inline' ? ref.image : await resolveImage(page, ref.id, signal);
                signal.throwIfAborted();
                if (!image) continue;
                found += 1;
                if (options.skipSmall && isTiny(image.width, image.height)) continue;
                if (!fitsCanvas(image.width, image.height, maxArea)) {
                  notSaved.push(s.tooLarge(number, image.width, image.height));
                  continue;
                }
                if (outputs.length >= MAX_IMAGES) {
                  notSaved.push(s.tooMany(MAX_IMAGES));
                  break pages;
                }
                const canvas = drawImage(image, jpeg);
                try {
                  const context = canvas.getContext('2d');
                  const pixels = context?.getImageData(0, 0, canvas.width, canvas.height).data;
                  const key = pixels ? fingerprint(canvas.width, canvas.height, pixels) : null;
                  if (key !== null && seen.has(key)) continue;
                  if (key !== null) seen.add(key);
                  index += 1;
                  outputs.push({
                    name: imageFileName(
                      file.name,
                      number,
                      pdf.numPages,
                      index,
                      image.width,
                      image.height,
                      options.format,
                    ),
                    blob: await canvasToBlob(
                      canvas,
                      jpeg ? 'image/jpeg' : 'image/png',
                      encoderQuality(options.format, options.quality),
                    ),
                  });
                } finally {
                  // Release the pixel buffer right away; large images add up quickly.
                  releaseCanvas(canvas);
                }
              }
            } finally {
              page.cleanup();
            }
          }
          if (outputs.length === 0 && notSaved.length === 0) {
            if (found === 0) throw new ToolError(s.noImages, { detail: s.noImagesHint });
            throw new ToolError(s.noneKept(found), { detail: s.noneKeptHint });
          }
          if (notSaved.length > 0) {
            outputs.push({
              name: reportFileName(file.name),
              blob: new Blob([reportText(file.name, notSaved)], { type: 'text/plain' }),
            });
          }
          return outputs;
        } finally {
          await pdf.loadingTask.destroy();
        }
      }}
    />
  );
}
