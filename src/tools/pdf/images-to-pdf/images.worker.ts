import type { ImageBlock } from '@/engines/pdf-compose';
import { exposeWorker, transfer } from '@/lib/worker';
import { buildImagesPdf } from './build';
import type { PagePlan } from './logic';

const api = {
  async build(
    images: ImageBlock[],
    plan: PagePlan[],
    onProgress?: (fraction: number) => void,
  ): Promise<Uint8Array> {
    const bytes = await buildImagesPdf(images, plan, onProgress);
    return transfer(bytes, [bytes.buffer]);
  },
};
export type ImagesWorkerApi = typeof api;
exposeWorker(api);
