import { fillPdfForm, readPdfForm, type FieldFill, type FillOptions } from '@/engines/pdf-form';
import { exposeWorker, transfer } from '@/lib/worker';

// pdf-lib parses and saves synchronously; here it cannot freeze the page, and Cancel can end it.
const api = {
  async read(file: Blob) {
    return readPdfForm(new Uint8Array(await file.arrayBuffer()));
  },
  async fill(file: Blob, fills: FieldFill[], options: FillOptions) {
    const result = await fillPdfForm(new Uint8Array(await file.arrayBuffer()), fills, options);
    return transfer(result, [result.bytes.buffer]);
  },
};

export type FormWorkerApi = typeof api;
exposeWorker(api);
