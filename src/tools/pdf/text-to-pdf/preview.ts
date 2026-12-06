import { ToolError } from '@/lib/errors';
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
): Promise<void> {
  const pdf = await openPdf(bytes.slice());
  try {
    const page = await pdf.getPage(1);
    const pixels = Math.min(1200, width * Math.min(2, globalThis.devicePixelRatio || 1));
    const viewport = page.getViewport({ scale: pixels / page.getViewport({ scale: 1 }).width });
    canvas.width = Math.ceil(viewport.width);
    canvas.height = Math.ceil(viewport.height);
    const context = canvas.getContext('2d');
    if (!context) throw new ToolError(s.previewFailed);
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    await page.render({ canvas, canvasContext: context, viewport }).promise;
  } finally {
    void pdf.loadingTask.destroy();
  }
}
