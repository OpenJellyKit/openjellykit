import { exposeWorker, transfer } from '@/lib/worker';
import { buildRedacted, unverifiablePages, type PageImage } from './logic';
import type { Options } from './options';

// pdf-lib parses and saves synchronously; here it cannot freeze the page, and Cancel can end it.
const api = {
  unverifiable(data: Uint8Array, keep: number[]) {
    return unverifiablePages(data, keep);
  },
  async build(
    data: Uint8Array | null,
    pageCount: number,
    images: PageImage[],
    options: Pick<Options, 'stripMetadata'>,
  ) {
    const result = await buildRedacted(data, pageCount, images, options);
    return transfer(result, [result.bytes.buffer]);
  },
};

export type RedactWorkerApi = typeof api;
exposeWorker(api);
