/**
 * Draws one PDF page to a picture in the browser. Kept to this folder: no engine renders PDF pages
 * to encoded pictures yet, and tools cannot share code with each other.
 */
import { encodeCanvas, MAX_SIDE, maxCanvasPixels, releaseCanvas } from '@/engines/image-canvas';
import { abortError, ToolError } from '@/lib/errors';
import type { PDFDocumentProxy } from '@/lib/vendor/pdfjs';
import { checkPageSize, picturePixels, type Size } from './logic';
import { s } from './strings';

export type PagePicture = { blob: Blob; size: Size; reduced: boolean };

/** True when the canvas really holds the pixel at (x, y): a canvas past the browser's limit holds none. */
function holds(context: CanvasRenderingContext2D, x: number, y: number): boolean {
  try {
    return context.getImageData(x, y, 1, 1).data[3] === 255;
  } catch {
    return false;
  }
}

export async function pagePicture(
  pdf: PDFDocumentProxy,
  number: number,
  dpi: number,
  encode: { type: 'image/jpeg' | 'image/png'; quality: number },
  signal: AbortSignal,
): Promise<PagePicture> {
  signal.throwIfAborted();
  const page = await pdf.getPage(number);
  let canvas: HTMLCanvasElement | null = null;
  try {
    signal.throwIfAborted();
    const base = page.getViewport({ scale: 1 });
    const size = checkPageSize({ width: base.width, height: base.height }, number);
    const pixels = picturePixels(size, dpi, { maxPixels: maxCanvasPixels(), maxSide: MAX_SIDE });
    canvas = document.createElement('canvas');
    canvas.width = pixels.width;
    canvas.height = pixels.height;
    const context = canvas.getContext('2d');
    if (!context) throw new ToolError(s.couldNotDraw(number), { detail: s.couldNotDrawDetail });
    // Paper is white; a PDF page has no background of its own.
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, pixels.width, pixels.height);
    if (!holds(context, pixels.width - 1, pixels.height - 1)) {
      throw new ToolError(s.couldNotDraw(number), { detail: s.couldNotDrawDetail });
    }
    const viewport = page.getViewport({ scale: pixels.width / size.width });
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
    if (!holds(context, pixels.width - 1, pixels.height - 1) || !holds(context, 0, 0)) {
      throw new ToolError(s.couldNotDraw(number), { detail: s.couldNotDrawDetail });
    }
    const blob = await encodeCanvas(canvas, { type: encode.type, quality: encode.quality });
    signal.throwIfAborted();
    return { blob, size, reduced: pixels.reduced };
  } finally {
    releaseCanvas(canvas);
    page.cleanup();
  }
}
