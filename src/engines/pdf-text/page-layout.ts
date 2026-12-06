import { loadPdfJs, type PDFPageProxy } from '@/lib/vendor/pdfjs';
import { findRules, placeRuns, type Matrix, type PlacedRun, type Rule } from './geometry';

/** One page's text and rules in display space (see geometry.ts). */
export type PageLayout = {
  /** One-based. */
  number: number;
  /** As shown, in points, rotation applied. */
  width: number;
  height: number;
  /** The page's own /Rotate, in degrees. */
  rotation: number;
  runs: PlacedRun[];
  rules: Rule[];
  /** Images the page paints. */
  images: number;
  /** The page drew too many paths to read them all; `rules` holds those read. */
  truncated: boolean;
};

/**
 * Reads where a page's text and straight lines are, as the page is shown. The
 * text comes from `getTextContent`, the lines from the operator list (with
 * annotations left out). Both are computed in pdf.js's own worker.
 */
export async function readPageLayout(
  page: PDFPageProxy,
  options: { signal?: AbortSignal } = {},
): Promise<PageLayout> {
  const pdfjs = await loadPdfJs();
  options.signal?.throwIfAborted();
  const viewport = page.getViewport({ scale: 1 });
  const transform = viewport.transform as unknown as Matrix;
  const content = await page.getTextContent();
  options.signal?.throwIfAborted();
  const list = await page.getOperatorList({ annotationMode: pdfjs.AnnotationMode.DISABLE });
  options.signal?.throwIfAborted();
  const view = { width: viewport.width, height: viewport.height, transform };
  const found = findRules(list.fnArray, list.argsArray, pdfjs.OPS, view);
  return {
    number: page.pageNumber,
    width: viewport.width,
    height: viewport.height,
    rotation: page.rotate,
    runs: placeRuns(content.items, transform),
    rules: found.rules,
    images: found.images,
    truncated: found.truncated,
  };
}
