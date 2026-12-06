import { openPdf } from '@/engines/pdf-pages';
import { exposeWorker, transfer } from '@/lib/worker';
import { buildCombinedPdf, type CombineInput } from './build';
import type { Options } from './options';

const api = {
  /** Page count of one PDF, for the line beside it in the list. */
  async countPages(file: Blob, name: string): Promise<number> {
    return (await openPdf(new Uint8Array(await file.arrayBuffer()), { name })).getPageCount();
  },
  async combine(
    inputs: CombineInput[],
    options: Options,
    onProgress?: (fraction: number) => void,
  ): Promise<Uint8Array> {
    const bytes = await buildCombinedPdf(inputs, options, { onProgress });
    return transfer(bytes, [bytes.buffer]);
  },
};
export type CombineWorkerApi = typeof api;
exposeWorker(api);
