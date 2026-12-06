import { exposeWorker, transfer } from '@/lib/worker';
import { decodePages, type DecodedPage, type PageFailure } from './logic';

export type { DecodedPage, PageFailure };

/** Decodes the listed pages one at a time; the pixels of each are moved, not copied, to `onPage`. */
async function convertPages(
  bytes: Uint8Array,
  numbers: number[],
  opaque: boolean,
  onPage: (result: DecodedPage | PageFailure) => Promise<void>,
): Promise<void> {
  await decodePages(bytes, numbers, opaque, (result) =>
    onPage('rgba' in result ? transfer(result, [result.rgba.buffer]) : result),
  );
}

const api = { convertPages };
export type PagesWorkerApi = typeof api;
exposeWorker(api);
