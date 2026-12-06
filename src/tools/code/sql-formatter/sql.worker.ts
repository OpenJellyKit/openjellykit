import { isToolError } from '@/lib/errors';
import { exposeWorker } from '@/lib/worker';
import { processSql, type SqlResult } from './logic';
import type { Options } from './options';

export type SqlOutcome =
  ({ ok: true } & SqlResult) | { ok: false; message: string; detail: string | undefined };

// A long script can take a while to parse; here it never blocks typing, and an
// edit can terminate a run that is out of date. A ToolError comes back as data
// because its detail (the line and column) would not survive the trip.
async function run(source: string, options: Options): Promise<SqlOutcome> {
  try {
    return { ok: true, ...(await processSql(source, options)) };
  } catch (error) {
    if (isToolError(error)) return { ok: false, message: error.message, detail: error.detail };
    throw error;
  }
}

const api = { run };

export type SqlWorkerApi = typeof api;

exposeWorker(api);
