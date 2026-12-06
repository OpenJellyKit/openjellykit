import { checkDpi } from '@/engines/pdf-page-raster';
import { openPdf, pdfFileName, savePdf } from '@/engines/pdf-pages';
import { code } from '@/lib/strings';

export type GrayPlan = { method: 'overlay' } | { method: 'images'; dpi: number };

/** The options as a plan: a gray layer over each page, or every page redrawn in gray at a DPI. */
export function planFor(options: { method: 'overlay' | 'images'; dpi: string }): GrayPlan {
  if (options.method === 'overlay') return { method: 'overlay' };
  const dpi = Number(options.dpi);
  checkDpi(dpi);
  return { method: 'images', dpi };
}

/** "Brochure.pdf" -> "Brochure-grayscale.pdf". */
export function outputName(name: string): string {
  return pdfFileName(name, 'grayscale');
}

/**
 * Covers every page with a white rectangle painted in the Saturation blend
 * mode. Blending takes the hue and saturation of the white (none) and the
 * luminosity of what is underneath, so everything drawn on the page shows as
 * its own gray, while the text, vectors and images underneath stay as they
 * are: selectable, searchable and sharp at any zoom. The rectangle covers the
 * whole media box, so cropping and rotation make no difference. Annotations
 * (comments, form fields) are drawn by readers above the page content, so
 * they are not covered.
 */
export async function grayOverlay(
  data: Uint8Array,
  options: { signal?: AbortSignal; onPage?: (done: number, total: number) => void } = {},
): Promise<Uint8Array<ArrayBuffer>> {
  const lib = await import('pdf-lib');
  const document = await openPdf(data);
  // pdf-lib's drawing options offer only the separable blend modes, so the
  // graphics state and the operators are written directly.
  const state = document.context.obj({ Type: code`ExtGState`, BM: code`Saturation` });
  const pages = document.getPages();
  pages.forEach((page, index) => {
    options.signal?.throwIfAborted();
    const box = page.getMediaBox();
    const key = page.node.newExtGState(code`Gray`, state);
    page.pushOperators(
      lib.pushGraphicsState(),
      lib.setGraphicsState(key),
      lib.setFillingRgbColor(1, 1, 1),
      lib.rectangle(box.x, box.y, box.width, box.height),
      lib.fill(),
      lib.popGraphicsState(),
    );
    options.onPage?.(index + 1, pages.length);
  });
  options.signal?.throwIfAborted();
  return savePdf(document);
}
