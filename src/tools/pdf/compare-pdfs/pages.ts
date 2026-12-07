import { layoutText, toRuns } from '@/engines/pdf-text';
import { ToolError } from '@/lib/errors';
import type { PDFDocumentProxy } from '@/lib/vendor/pdfjs';
import { transfer } from '@/lib/worker';
import { drawPage, releaseCanvas, shownSize } from '@/ui/pdf-stage';
import {
  comparableText,
  comparePlan,
  padToWhite,
  type ComparePlan,
  type PageScan,
  type Size,
} from './logic';
import { s } from './strings';
import { pixelWorker } from './workers';

/*
 * The part of comparing that needs a browser: pdf.js draws a page and reads
 * its text. What is drawn and how the pixels are judged is decided in
 * logic.ts.
 */

/** One page of each PDF as pixels on a shared white sheet. */
export type PagePair = {
  /** One-based. */
  page: number;
  plan: ComparePlan;
  /** Each page's size in points, or null where that PDF has no such page. */
  sizeA: Size | null;
  sizeB: Size | null;
  /** RGBA, `plan.width` × `plan.height`. */
  a: Uint8ClampedArray | null;
  b: Uint8ClampedArray | null;
};

async function pagePixels(
  pdf: PDFDocumentProxy,
  page: number,
  size: Size,
  signal: AbortSignal,
): Promise<Uint8ClampedArray> {
  const drawn = await drawPage(pdf, page, () => size, signal);
  try {
    const context = drawn.canvas.getContext('2d');
    if (!context) throw new ToolError(s.pageFailed(page));
    return context.getImageData(0, 0, drawn.canvas.width, drawn.canvas.height).data;
  } finally {
    releaseCanvas(drawn.canvas);
  }
}

/** Draws page `page` of both PDFs at one scale and lays each on the sheet they share. */
export async function drawPair(
  a: PDFDocumentProxy,
  b: PDFDocumentProxy,
  page: number,
  signal: AbortSignal,
): Promise<PagePair> {
  const sizeA = page <= a.numPages ? await shownSize(a, page) : null;
  const sizeB = page <= b.numPages ? await shownSize(b, page) : null;
  signal.throwIfAborted();
  const plan = comparePlan(sizeA, sizeB);
  const sheet = { width: plan.width, height: plan.height };
  const pixelsA = plan.a
    ? padToWhite(await pagePixels(a, page, plan.a, signal), plan.a, sheet)
    : null;
  const pixelsB = plan.b
    ? padToWhite(await pagePixels(b, page, plan.b, signal), plan.b, sheet)
    : null;
  signal.throwIfAborted();
  return { page, plan, sizeA, sizeB, a: pixelsA, b: pixelsB };
}

/** Compares the pixels of one page of both PDFs. A page only one of them has is not drawn. */
export async function scanPage(
  a: PDFDocumentProxy,
  b: PDFDocumentProxy,
  page: number,
  signal: AbortSignal,
): Promise<PageScan> {
  if (page > a.numPages || page > b.numPages) return { total: 0, histogram: [], mismatch: false };
  const pair = await drawPair(a, b, page, signal);
  const { width, height } = pair.plan;
  const first = pair.a!;
  const second = pair.b!;
  const histogram = await pixelWorker.run((api) =>
    api.histogram(
      transfer(first, [first.buffer]),
      transfer(second, [second.buffer]),
      width,
      height,
    ),
  );
  return { total: width * height, histogram, mismatch: pair.plan.mismatch };
}

/** The text of one page, as lines rebuilt from where each string sits. Empty for a scan. */
export async function pageText(pdf: PDFDocumentProxy, page: number): Promise<string> {
  const proxy = await pdf.getPage(page);
  try {
    const content = await proxy.getTextContent();
    return comparableText(layoutText(toRuns(content.items)));
  } finally {
    proxy.cleanup();
  }
}
