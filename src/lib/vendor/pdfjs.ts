/**
 * pdf.js (rendering and text extraction), self-hosted.
 *
 * Use pdf-lib for writing PDFs (merge, split, stamp). Use this when you need to
 * *read* one: draw pages to a canvas, extract text, list fonts.
 *
 *   const pdf = await openPdf(await file.arrayBuffer());
 *   const page = await pdf.getPage(1);
 */
import type { PDFDocumentProxy } from 'pdfjs-dist';
import { ToolError } from '../errors';
import { lazyLib } from '../lazy';
import { ENGINE_DOWNLOAD_MB, engineUnavailable } from './engine-size';
import { absoluteVendorUrl, vendorUrls } from './urls';
import { s } from '@/strings/vendor/pdfjs';

export type { PDFDocumentProxy, PDFPageProxy } from 'pdfjs-dist';

export const loadPdfJs = lazyLib(async () => {
  const pdfjs = await import('pdfjs-dist');
  pdfjs.GlobalWorkerOptions.workerSrc = absoluteVendorUrl(vendorUrls.pdfjs.worker);
  return pdfjs;
});

/** What pdf.js says about a document it read; anything else is the engine failing to start. */
const DOCUMENT_ERRORS = new Set([
  'InvalidPDFException',
  'PasswordException',
  'FormatError',
  'ResponseException',
  'AbortException',
  'UnknownErrorException',
]);

/** The engine could not be had: offline on its first use, or broken in this browser. */
function engineFailure(cause: unknown): ToolError {
  return engineUnavailable(
    s.offlineFirstRun(ENGINE_DOWNLOAD_MB.pdfjs),
    () => new ToolError(s.engineCouldNotStart, { cause }),
    cause,
  );
}

/** Opens a PDF from bytes. The buffer is consumed; pass a copy to keep yours. */
export async function openPdf(
  data: ArrayBuffer | Uint8Array,
  options: { password?: string } = {},
): Promise<PDFDocumentProxy> {
  let pdfjs: Awaited<ReturnType<typeof loadPdfJs>>;
  try {
    pdfjs = await loadPdfJs();
  } catch (cause) {
    throw engineFailure(cause);
  }
  try {
    return await pdfjs.getDocument({
      data,
      password: options.password,
      cMapUrl: absoluteVendorUrl(vendorUrls.pdfjs.cmaps),
      cMapPacked: true,
      standardFontDataUrl: absoluteVendorUrl(vendorUrls.pdfjs.standardFonts),
      wasmUrl: absoluteVendorUrl(vendorUrls.pdfjs.wasm),
      iccUrl: absoluteVendorUrl(vendorUrls.pdfjs.iccs),
      // Never let a document pull resources from the network.
      disableAutoFetch: true,
      disableStream: true,
    }).promise;
  } catch (cause) {
    const name = cause instanceof Error ? cause.name : '';
    if (name === 'PasswordException') {
      throw new ToolError(s.thisPdfIsPasswordProtected, {
        detail: s.removeThePasswordFirst,
        cause,
      });
    }
    // Its worker could not be fetched: the document was never looked at.
    if (!DOCUMENT_ERRORS.has(name)) {
      const failure = engineFailure(cause);
      if (failure.retry) throw failure;
    }
    throw new ToolError(s.thatFileCouldNot, {
      detail: cause instanceof Error ? cause.message : undefined,
      cause,
    });
  }
}
