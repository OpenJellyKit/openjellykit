import { abortError, ToolError } from '@/lib/errors';
import { releaseCanvas } from '@/lib/files';
import { openPdf } from '@/lib/vendor/pdfjs';
import { s } from './strings';

/**
 * Draws page 1 of a PDF into `canvas`, `width` CSS pixels wide. The canvas is
 * at most 1200 pixels wide whatever the screen, well inside iPhone limits.
 */
export async function drawFirstPage(
  bytes: Uint8Array,
  canvas: HTMLCanvasElement,
  width: number,
  signal?: AbortSignal,
): Promise<void> {
  signal?.throwIfAborted();
  const pdf = await openPdf(bytes.slice());
  let completed = false;
  try {
    signal?.throwIfAborted();
    const page = await pdf.getPage(1);
    try {
      signal?.throwIfAborted();
      const pixels = Math.min(1200, width * Math.min(2, globalThis.devicePixelRatio || 1));
      const viewport = page.getViewport({ scale: pixels / page.getViewport({ scale: 1 }).width });
      canvas.width = Math.max(1, Math.ceil(viewport.width));
      canvas.height = Math.max(1, Math.ceil(viewport.height));
      const context = canvas.getContext('2d');
      if (!context) throw new ToolError(s.previewFailed);
      context.fillStyle = '#ffffff';
      context.fillRect(0, 0, canvas.width, canvas.height);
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
      completed = true;
    } finally {
      page.cleanup();
      if (!completed && !signal?.aborted) releaseCanvas(canvas);
    }
  } finally {
    await pdf.loadingTask.destroy();
  }
}
