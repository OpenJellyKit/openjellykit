import { isToolError } from '@/lib/errors';
import { exposeWorker } from '@/lib/worker';
import { formatGraphql, type GraphqlResult } from './logic';
import type { Options } from './options';

export type GraphqlOutcome =
  ({ ok: true } & GraphqlResult) | { ok: false; message: string; detail: string | undefined };

// A large schema takes a moment to parse, check and print; here it never
// blocks typing, and an edit can terminate a run that is out of date. A
// ToolError comes back as data because its detail (the line and column)
// would not survive the trip.
async function run(source: string, options: Options): Promise<GraphqlOutcome> {
  try {
    return { ok: true, ...(await formatGraphql(source, options)) };
  } catch (error) {
    if (isToolError(error)) return { ok: false, message: error.message, detail: error.detail };
    throw error;
  }
}

const api = { run };

export type GraphqlWorkerApi = typeof api;

exposeWorker(api);
