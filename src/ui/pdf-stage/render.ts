import { abortError, ToolError } from '@/lib/errors';
import type { PDFDocumentProxy } from '@/lib/vendor/pdfjs';
import { s } from '@/strings/ui/pdf-stage';

/** A page's size as it is shown: its crop box, turned by its rotation, in points. */
export type ShownSize = { width: number; height: number };

export type DrawnPage = {
  /** The page drawn on white paper. Empty it with `releaseCanvas` when done. */
  canvas: HTMLCanvasElement;
  shown: ShownSize;
};

/** Gives a canvas's pixels back at once; large pages add up quickly. */
export function releaseCanvas(canvas: HTMLCanvasElement | null | undefined): void {
  if (!canvas) return;
  canvas.width = 0;
  canvas.height = 0;
}

/** The size one page is shown at, without drawing it. */
export async function shownSize(pdf: PDFDocumentProxy, pageNumber: number): Promise<ShownSize> {
  const page = await pdf.getPage(pageNumber);
  try {
    const base = page.getViewport({ scale: 1 });
    return { width: base.width, height: base.height };
  } finally {
    page.cleanup();
  }
}

/**
 * Draws one page of an open document onto a new canvas, on white paper (a PDF
 * page has no background of its own). `size` says how many pixels: a function
 * of the page's shown size, so a caller can ask for a width or for a DPI.
 * Aborting the signal stops pdf.js mid-page and rejects with an AbortError;
 * the canvas is released either way unless it is handed back.
 */
export async function drawPage(
  pdf: PDFDocumentProxy,
  pageNumber: number,
  size: (shown: ShownSize) => { width: number; height: number },
  signal?: AbortSignal,
): Promise<DrawnPage> {
  signal?.throwIfAborted();
  const page = await pdf.getPage(pageNumber);
  let canvas: HTMLCanvasElement | null = null;
  let handedBack = false;
  try {
    signal?.throwIfAborted();
    const base = page.getViewport({ scale: 1 });
    const shown = { width: base.width, height: base.height };
    const pixels = size(shown);
    canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(pixels.width));
    canvas.height = Math.max(1, Math.round(pixels.height));
    const context = canvas.getContext('2d');
    if (!context) throw new ToolError(s.noCanvas, { detail: s.noCanvasDetail });
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    const viewport = page.getViewport({ scale: canvas.width / base.width });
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
    handedBack = true;
    return { canvas, shown };
  } finally {
    page.cleanup();
    if (!handedBack) releaseCanvas(canvas);
  }
}
