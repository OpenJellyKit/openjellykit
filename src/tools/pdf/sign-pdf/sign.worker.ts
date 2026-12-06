import { exposeWorker, transfer } from '@/lib/worker';
import { signPdf, type PlacedImage } from './logic';

// pdf-lib parses and saves synchronously; here it cannot freeze the page, and Cancel can end it.
const api = {
  async sign(data: Uint8Array, images: Uint8Array[], placements: PlacedImage[]) {
    const result = await signPdf(data, images, placements);
    return transfer(result, [result.bytes.buffer]);
  },
};

export type SignWorkerApi = typeof api;
exposeWorker(api);
