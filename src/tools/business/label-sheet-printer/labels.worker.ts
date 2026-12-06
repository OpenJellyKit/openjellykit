import { loadVendorFont } from '@/engines/pdf-compose';
import { exposeWorker, transfer } from '@/lib/worker';
import type { Options } from './options';
import { labelPdf } from './pdf';

const api = {
  async make(text: string, options: Options, onProgress?: (fraction: number) => void) {
    const result = await labelPdf(text, options, (file) => loadVendorFont(file), onProgress);
    return transfer(result, [result.bytes.buffer]);
  },
};

export type LabelsWorkerApi = typeof api;
exposeWorker(api);
