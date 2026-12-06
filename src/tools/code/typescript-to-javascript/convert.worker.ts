import { isToolError } from '@/lib/errors';
import { exposeWorker } from '@/lib/worker';
import { convertTypeScript, type ConvertResult } from './logic';
import type { Options } from './options';

export type ConvertOutcome =
  ({ ok: true } & ConvertResult) | { ok: false; message: string; detail: string | undefined };

// A long file can take a moment to parse and reformat; here it never blocks
// typing, and an edit can terminate a run that is out of date. A ToolError
// comes back as data because its detail (the line and column) would not
// survive the trip.
async function run(source: string, options: Options): Promise<ConvertOutcome> {
  try {
    return { ok: true, ...(await convertTypeScript(source, options)) };
  } catch (error) {
    if (isToolError(error)) return { ok: false, message: error.message, detail: error.detail };
    throw error;
  }
}

const api = { run };

export type ConvertWorkerApi = typeof api;

exposeWorker(api);
