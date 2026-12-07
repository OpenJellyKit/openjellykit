import { exposeWorker, transfer } from '@/lib/worker';
import { editPdf, readFontTable, type PageDrawing } from './logic';

// pdf-lib parses and saves synchronously; here it cannot freeze the page, and Cancel can end it.
const api = {
  /** The standard fonts' measures, read from pdf-lib without loading it into the page. */
  fonts: () => readFontTable(),
  async edit(data: Uint8Array, drawings: PageDrawing[], images: Uint8Array[]) {
    const result = await editPdf(data, drawings, images);
    return transfer(result, [result.bytes.buffer]);
  },
};

export type EditWorkerApi = typeof api;
exposeWorker(api);
