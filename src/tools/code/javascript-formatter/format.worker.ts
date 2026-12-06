import { isToolError } from '@/lib/errors';
import { exposeWorker } from '@/lib/worker';
import { formatScript } from './logic';
import type { Options } from './options';

export type FormatOutcome =
  { ok: true; output: string } | { ok: false; message: string; detail: string | undefined };

// A large bundle can take Prettier seconds; here typing never waits for it and
// an edit can terminate a run that is out of date. A ToolError comes back as
// data because its detail (the line and column) would not survive the trip.
async function run(source: string, options: Options): Promise<FormatOutcome> {
  try {
    return { ok: true, output: await formatScript(source, options) };
  } catch (error) {
    if (isToolError(error)) return { ok: false, message: error.message, detail: error.detail };
    throw error;
  }
}

const api = { run };

export type FormatWorkerApi = typeof api;

exposeWorker(api);
