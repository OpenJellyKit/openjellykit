import {
  runRecipe,
  type RecipeRun,
  type RecipeStep,
  type RunProgress,
} from '@/engines/byte-recipe';
import { exposeWorker, transfer } from '@/lib/worker';

const api = {
  /**
   * Runs a recipe and hands every output back without copying it. The next
   * step does not start until `onProgress` settles, so the page keeps pace.
   */
  async run(
    input: Uint8Array,
    steps: RecipeStep[],
    onProgress?: (progress: RunProgress) => void | Promise<void>,
  ): Promise<RecipeRun> {
    const run = await runRecipe(input, steps, { onProgress });
    // Several views can share one buffer (a turned-off step passes its input on); each is moved once.
    const buffers = new Set<ArrayBuffer>();
    for (const bytes of [...run.steps.map((step) => step.output), run.output]) {
      if (bytes && bytes.buffer instanceof ArrayBuffer && bytes.buffer.byteLength > 0) {
        buffers.add(bytes.buffer);
      }
    }
    return transfer(run, [...buffers]);
  },
};

export type RecipeWorkerApi = typeof api;

exposeWorker(api);
