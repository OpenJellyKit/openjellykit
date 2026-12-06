import { isToolError } from '@/lib/errors';
import { exposeWorker } from '@/lib/worker';
import { processCss, type CssResult } from './logic';
import type { Options } from './options';

export type CssOutcome =
  ({ ok: true } & CssResult) | { ok: false; message: string; detail: string | undefined };

// Formatting a large stylesheet can take a while; here it never blocks typing,
// and an edit can terminate a run that is out of date. A ToolError comes back
// as data because its detail (the line and column) would not survive the trip.
async function run(source: string, options: Options): Promise<CssOutcome> {
  try {
    return { ok: true, ...(await processCss(source, options)) };
  } catch (error) {
    if (isToolError(error)) return { ok: false, message: error.message, detail: error.detail };
    throw error;
  }
}

const api = { run };

export type CssWorkerApi = typeof api;

exposeWorker(api);
