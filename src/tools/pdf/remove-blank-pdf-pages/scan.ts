import { isAbortError, ToolError } from '@/lib/errors';
import { loadPdfJs, type PDFDocumentProxy } from '@/lib/vendor/pdfjs';
import { MAX_SCAN_PAGES, measureInk, renderSize, type PageScan } from './logic';
import { s } from './strings';

// The browser half of the check: draw each page small and hand its pixels to
// measureInk. One canvas, reused page after page and emptied at the end, so a
// long file costs no more memory than a single page.

export type ScanOptions = {
  signal: AbortSignal;
  onPage: (done: number, total: number) => void;
};

/**
 * Measures every page of an open document, in order. A page the renderer
 * cannot draw is recorded as failed, never as blank. Annotations and form
 * fields are drawn with their appearance, as a viewer shows them.
 */
export async function scanPages(pdf: PDFDocumentProxy, options: ScanOptions): Promise<PageScan[]> {
  const { signal, onPage } = options;
  const total = Math.min(pdf.numPages, MAX_SCAN_PAGES);
  const { AnnotationMode } = await loadPdfJs();
  signal.throwIfAborted();
  const canvas = document.createElement('canvas');
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) throw new ToolError(s.noCanvas);
  const scans: PageScan[] = [];
  try {
    for (let pageIndex = 0; pageIndex < total; pageIndex += 1) {
      signal.throwIfAborted();
      onPage(pageIndex, total);
      try {
        const page = await pdf.getPage(pageIndex + 1);
        try {
          signal.throwIfAborted();
          const shown = page.getViewport({ scale: 1 });
          const size = renderSize(shown.width, shown.height);
          canvas.width = size.width;
          canvas.height = size.height;
          context.fillStyle = '#ffffff';
          context.fillRect(0, 0, size.width, size.height);
          const task = page.render({
            canvas,
            canvasContext: context,
            viewport: page.getViewport({ scale: size.scale }),
            annotationMode: AnnotationMode.ENABLE,
          });
          const stop = () => task.cancel();
          signal.addEventListener('abort', stop, { once: true });
          try {
            await task.promise;
          } finally {
            signal.removeEventListener('abort', stop);
          }
          signal.throwIfAborted();
          const pixels = context.getImageData(0, 0, size.width, size.height).data;
          scans.push({ pageIndex, measure: measureInk(pixels, size.width, size.height) });
        } finally {
          page.cleanup();
        }
      } catch (error) {
        if (signal.aborted || isAbortError(error)) throw error;
        scans.push({ pageIndex, failed: true });
      }
    }
    onPage(total, total);
    return scans;
  } finally {
    canvas.width = 0;
    canvas.height = 0;
  }
}
