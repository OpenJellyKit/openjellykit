import { abortError, ToolError } from '@/lib/errors';
import { releaseCanvas } from '@/lib/files';
import { openPdf } from '@/lib/vendor/pdfjs';
import { s } from './strings';

/** Pixels across the preview at most, whatever the screen: well inside iPhone canvas limits. */
const MAX_WIDTH = 1200;

/**
 * Renders the first page of the converted PDF into `canvas`, `width` CSS
 * pixels across, so the person sees a slide before downloading. Throws when
 * the browser cannot draw it; the caller says so in words.
 */
export async function renderFirstPage(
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
      const natural = page.getViewport({ scale: 1 });
      const pixels = Math.min(MAX_WIDTH, width * Math.min(2, globalThis.devicePixelRatio || 1));
      const viewport = page.getViewport({ scale: pixels / natural.width });
      canvas.width = Math.max(1, Math.ceil(viewport.width));
      canvas.height = Math.max(1, Math.ceil(viewport.height));
      const context = canvas.getContext('2d');
      if (!context) throw new ToolError(s.previewFailed);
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
