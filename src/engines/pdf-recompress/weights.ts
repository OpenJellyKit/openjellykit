/* eslint-disable toolbox/no-hardcoded-strings -- the one string here is a PDF dictionary name (SMask), not text anyone reads. */
/**
 * Where the image data of a document sits, page by page: the stored length of
 * every image stream (and its soft mask) the page carries, each counted once.
 */
import type { PDFContext, PDFRef } from 'pdf-lib';
import type { PdfLib } from './graph';

/** The image data one page carries: images first met on this page, with their soft masks. */
export type PageImageWeight = { images: number; bytes: number };

export type ImageWeights = {
  /** One entry per page, in page order. */
  pages: PageImageWeight[];
  /** The sum of `pages[].bytes`: every image and soft mask counted once. */
  totalBytes: number;
  /**
   * Images carried by more than one page. Each is counted on the first page
   * that carries it and on no other, so the pages add up to the file's total.
   */
  shared: number;
};

/**
 * Measures, page by page, the stored length of the image streams each page
 * carries (`pages[i]` lists the images of page i, as `collectImages` finds
 * them). An image, or a soft mask, met again on a later page is not counted
 * again; images met on more than one page are counted in `shared`.
 */
export function imageWeights(lib: PdfLib, context: PDFContext, pages: PDFRef[][]): ImageWeights {
  const SMask = lib.PDFName.of('SMask');
  const firstPage = new Map<PDFRef, number>();
  const counted = new Set<PDFRef>();
  const shared = new Set<PDFRef>();

  const storedLength = (ref: PDFRef): number => {
    if (counted.has(ref)) return 0;
    counted.add(ref);
    const stream = context.lookup(ref);
    return stream instanceof lib.PDFRawStream ? stream.contents.length : 0;
  };

  let totalBytes = 0;
  const weights = pages.map((refs, index): PageImageWeight => {
    let images = 0;
    let bytes = 0;
    for (const ref of refs) {
      const first = firstPage.get(ref);
      if (first !== undefined) {
        if (first !== index) shared.add(ref);
        continue;
      }
      firstPage.set(ref, index);
      images += 1;
      bytes += storedLength(ref);
      const stream = context.lookup(ref);
      const mask = stream instanceof lib.PDFStream ? stream.dict.get(SMask) : undefined;
      if (mask instanceof lib.PDFRef) bytes += storedLength(mask);
    }
    totalBytes += bytes;
    return { images, bytes };
  });
  return { pages: weights, totalBytes, shared: shared.size };
}
