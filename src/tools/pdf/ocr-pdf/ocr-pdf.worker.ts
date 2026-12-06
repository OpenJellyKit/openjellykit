import type { PDFDocument } from 'pdf-lib';
import { openPdf, savePdf } from '@/engines/pdf-pages';
import {
  writeInvisibleText,
  type InvisibleReport,
  type InvisibleWord,
} from '@/engines/pdf-text-overlay';
import { isToolError, ToolError } from '@/lib/errors';
import { exposeWorker, transfer } from '@/lib/worker';
import { hasSignatures, scanPdfFromImage } from './logic';
import { s } from './strings';

/**
 * pdf-lib's parser and writer are synchronous, so the document is opened,
 * written to and saved here, off the page. It is opened once, at the start of
 * a run, so an encrypted or damaged file is refused before any page is read;
 * each page's words are written as soon as they are recognised, and only the
 * words cross over, never page images.
 */

/** A ToolError crossing back to the page loses its detail, so refusals come back as data. */
export type Refusal = { refused: { message: string; detail?: string } };

let current: PDFDocument | null = null;

function opened(): PDFDocument {
  if (!current) throw new ToolError(s.documentLost);
  return current;
}

const api = {
  async open(data: Uint8Array): Promise<{ pageCount: number; signed: boolean } | Refusal> {
    current = null;
    try {
      current = await openPdf(data);
      return { pageCount: current.getPageCount(), signed: await hasSignatures(current) };
    } catch (error) {
      if (isToolError(error)) return { refused: { message: error.message, detail: error.detail } };
      throw error;
    }
  },

  async write(index: number, words: InvisibleWord[]): Promise<InvisibleReport> {
    return writeInvisibleText(opened(), index, words);
  },

  async save(): Promise<Uint8Array> {
    const bytes = await savePdf(opened());
    current = null;
    return transfer(bytes, [bytes.buffer]);
  },

  async sample(image: Uint8Array, width: number, height: number): Promise<Uint8Array> {
    const bytes = await scanPdfFromImage(image, width, height);
    return transfer(bytes, [bytes.buffer]);
  },
};

export type OcrPdfWorkerApi = typeof api;
exposeWorker(api);
