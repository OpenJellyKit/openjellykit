import { exposeWorker, transfer } from '@/lib/worker';
import type { PosterPlan } from './logic';
import { writePosterPdf, type SliceRequest } from './pdf';

/**
 * pdf-lib blocks while it writes, so the PDF is put together here. The page draws each slice
 * (the canvas lives there) and hands it over when asked, one at a time.
 */
async function write(
  plan: PosterPlan,
  guide: boolean,
  slice: (request: SliceRequest) => Promise<Uint8Array>,
  onProgress: (done: number, total: number) => void,
): Promise<Uint8Array> {
  const bytes = await writePosterPdf(plan, guide, (request) => slice(request), {
    onProgress: (done, total) => void onProgress(done, total),
  });
  return transfer(bytes, [bytes.buffer]);
}

const api = { write };
export type PosterWorkerApi = typeof api;
exposeWorker(api);
