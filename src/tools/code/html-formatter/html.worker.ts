import { isToolError } from '@/lib/errors';
import { exposeWorker } from '@/lib/worker';
import { processHtml, type HtmlResult } from './logic';
import type { Options } from './options';

export type HtmlOutcome =
  ({ ok: true } & HtmlResult) | { ok: false; message: string; detail: string | undefined };

// A large document can take a while to format or minify; here it never blocks
// typing, and an edit can terminate a run that is out of date. A ToolError
// comes back as data because its detail (the line and column) would not
// survive the trip.
async function run(source: string, options: Options): Promise<HtmlOutcome> {
  try {
    return { ok: true, ...(await processHtml(source, options)) };
  } catch (error) {
    if (isToolError(error)) return { ok: false, message: error.message, detail: error.detail };
    throw error;
  }
}

const api = { run };

export type HtmlWorkerApi = typeof api;

exposeWorker(api);
