import { abortError, ToolError } from '@/lib/errors';
import { canvasToBlob, releaseCanvas } from '@/lib/files';
import { openPdf } from '@/lib/vendor/pdfjs';
import { grayPlane } from './pixels';
import { CANVAS_PIXEL_LIMIT, checkDpi, rasterSize } from './size';
import { s } from './strings';
import { createRasterPdf } from './writer';

/** How each drawn page is stored: JPEG at a quality from 1 to 100, or lossless 8-bit gray. */
export type RasterEncoding = { kind: 'jpeg'; quality: number } | { kind: 'gray' };

export type RasterizeProgress =
  { stage: 'loading' } | { stage: 'page'; page: number; pages: number } | { stage: 'saving' };

export type RasterizeOptions = {
  /** Resolution to draw at, 36 to 600. */
  dpi: number;
  encoding: RasterEncoding;
  /** Changes a page's RGBA pixels in place after drawing, before encoding. */
  pixels?: (data: Uint8ClampedArray) => void;
  /** Pixel ceiling per page. Default `CANVAS_PIXEL_LIMIT`, the iPhone's. */
  maxPixels?: number;
  signal?: AbortSignal;
  onProgress?: (event: RasterizeProgress) => void;
};

export type RasterizeResult = {
  bytes: Uint8Array<ArrayBuffer>;
  pageCount: number;
  /** One-based numbers of the pages drawn below the asked resolution to fit the canvas limit. */
  reducedPages: number[];
  /** The lowest resolution any page was drawn at. */
  lowestDpi: number;
};

/**
 * Draws every page with pdf.js (browser only: it needs a canvas) and writes a
 * new PDF of one image per page, each page the size it was displayed at.
 * Text, links, form fields, bookmarks, attachments and metadata do not
 * survive; that is the point for some tools and a cost for others, and the
 * tool must say which. Takes over `data`.
 */
export async function rasterizePdf(
  data: Uint8Array,
  options: RasterizeOptions,
): Promise<RasterizeResult> {
  const { dpi, encoding, signal, onProgress } = options;
  checkDpi(dpi);
  if (encoding.kind === 'jpeg') {
    const q = encoding.quality;
    if (!Number.isFinite(q) || q < 1 || q > 100) throw new ToolError(s.badQuality);
  }
  signal?.throwIfAborted();
  onProgress?.({ stage: 'loading' });
  const pdf = await openPdf(data);
  try {
    signal?.throwIfAborted();
    const writer = await createRasterPdf();
    const reducedPages: number[] = [];
    let lowestDpi = dpi;
    for (let number = 1; number <= pdf.numPages; number += 1) {
      signal?.throwIfAborted();
      onProgress?.({ stage: 'page', page: number, pages: pdf.numPages });
      const page = await pdf.getPage(number);
      let canvas: HTMLCanvasElement | null = null;
      try {
        signal?.throwIfAborted();
        const base = page.getViewport({ scale: 1 });
        const size = rasterSize(
          base.width,
          base.height,
          dpi,
          options.maxPixels ?? CANVAS_PIXEL_LIMIT,
        );
        if (size.reduced) reducedPages.push(number);
        lowestDpi = Math.min(lowestDpi, size.dpi);
        canvas = document.createElement('canvas');
        canvas.width = size.width;
        canvas.height = size.height;
        const context = canvas.getContext('2d', { willReadFrequently: true });
        if (!context) throw new ToolError(s.noDrawingSurface, { detail: s.noDrawingSurfaceDetail });
        // PDF pages have no background of their own; paper is white.
        context.fillStyle = '#ffffff';
        context.fillRect(0, 0, size.width, size.height);
        const viewport = page.getViewport({ scale: size.width / base.width });
        signal?.throwIfAborted();
        const task = page.render({ canvas, canvasContext: context, viewport });
        const stop = () => task.cancel();
        signal?.addEventListener('abort', stop, { once: true });
        try {
          await task.promise;
        } catch (error) {
          if (signal?.aborted) throw abortError();
          throw error;
        } finally {
          signal?.removeEventListener('abort', stop);
        }
        signal?.throwIfAborted();
        if (encoding.kind === 'gray' || options.pixels) {
          const image = context.getImageData(0, 0, size.width, size.height);
          options.pixels?.(image.data);
          if (encoding.kind === 'gray') {
            await writer.addPage(base.width, base.height, {
              kind: 'gray',
              width: size.width,
              height: size.height,
              pixels: grayPlane(image.data),
            });
            continue;
          }
          context.putImageData(image, 0, 0);
        }
        const blob = await canvasToBlob(canvas, 'image/jpeg', Math.round(encoding.quality) / 100);
        signal?.throwIfAborted();
        await writer.addPage(base.width, base.height, {
          kind: 'jpeg',
          bytes: new Uint8Array(await blob.arrayBuffer()),
        });
      } finally {
        page.cleanup();
        // Release the pixel buffer right away; large pages add up quickly.
        releaseCanvas(canvas);
      }
    }
    signal?.throwIfAborted();
    onProgress?.({ stage: 'saving' });
    return { bytes: await writer.save(), pageCount: writer.pageCount, reducedPages, lowestDpi };
  } finally {
    await pdf.loadingTask.destroy();
  }
}
