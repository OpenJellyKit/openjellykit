/**
 * What a tool's worker exposes, so every tool runs pdf-lib off the main thread
 * the same way:
 *
 *   // compose.worker.ts
 *   import { composeWorkerApi } from '@/engines/pdf-compose';
 *   import { exposeWorker } from '@/lib/worker';
 *   export type ComposeWorkerApi = typeof composeWorkerApi;
 *   exposeWorker(composeWorkerApi);
 *
 * and in Tool.tsx, `worker.run((api) => api.compose(blocks, setup, font, workerCallback(onProgress)), signal)`.
 */
import { transfer } from '@/lib/worker';
import { composePdf, type Composed } from './draw';
import type { Block, PageSetup } from './model';
import { loadVendorFont } from './text';

export const composeWorkerApi = {
  async compose(
    blocks: Block[],
    setup: PageSetup,
    customFont: Uint8Array | undefined,
    onProgress?: (fraction: number) => void,
  ): Promise<Composed> {
    const result = await composePdf(blocks, setup, {
      loadFont: (file) => loadVendorFont(file),
      customFont,
      onProgress,
    });
    return transfer(result, [result.bytes.buffer]);
  },
};
