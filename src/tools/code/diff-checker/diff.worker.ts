import { isToolError } from '@/lib/errors';
import { exposeWorker } from '@/lib/worker';
import { compareTexts, type Comparison } from './logic';
import type { Options } from './options';

export type DiffOutcome =
  ({ ok: true } & Comparison) | { ok: false; message: string; detail: string | undefined };

// How long a comparison takes depends on how different the texts are, so it
// runs here, where an edit can terminate it. A ToolError comes back as data
// because its detail would not survive the trip.
async function run(original: string, changed: string, options: Options): Promise<DiffOutcome> {
  try {
    return { ok: true, ...(await compareTexts(original, changed, options)) };
  } catch (error) {
    if (isToolError(error)) return { ok: false, message: error.message, detail: error.detail };
    throw error;
  }
}

const api = { run };

export type DiffWorkerApi = typeof api;

exposeWorker(api);
