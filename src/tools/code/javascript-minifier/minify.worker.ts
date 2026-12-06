import { isToolError } from '@/lib/errors';
import { exposeWorker } from '@/lib/worker';
import { minifyJavaScript, type MinifyResult } from './logic';
import type { Options } from './options';

export type MinifyOutcome =
  ({ ok: true } & MinifyResult) | { ok: false; message: string; detail: string | undefined };

// Terser on a large bundle can take seconds; here typing never waits for it
// and an edit can terminate a run that is out of date. A ToolError comes back
// as data because its detail (the line and column) would not survive the trip.
async function run(source: string, options: Options): Promise<MinifyOutcome> {
  try {
    return { ok: true, ...(await minifyJavaScript(source, options)) };
  } catch (error) {
    if (isToolError(error)) return { ok: false, message: error.message, detail: error.detail };
    throw error;
  }
}

const api = { run };

export type MinifyWorkerApi = typeof api;

exposeWorker(api);
