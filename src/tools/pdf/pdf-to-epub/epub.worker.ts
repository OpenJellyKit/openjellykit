import { exposeWorker, transfer } from '@/lib/worker';
import { makeEpub, type BookMeta, type EpubResult } from './epub';
import type { OutlineEntry, PageLines } from './logic';
import type { Options } from './options';

const api = {
  async make(
    pages: PageLines[],
    outline: OutlineEntry[],
    meta: BookMeta,
    options: Options,
  ): Promise<EpubResult> {
    const result = await makeEpub(pages, outline, meta, options);
    return transfer(result, [result.bytes.buffer as ArrayBuffer]);
  },
};
export type EpubWorkerApi = typeof api;
exposeWorker(api);
