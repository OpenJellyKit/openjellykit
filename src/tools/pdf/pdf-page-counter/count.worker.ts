import { readGeometry } from '@/engines/pdf-geometry';
import { describeError, type ErrorDescription } from '@/lib/errors';
import { exposeWorker } from '@/lib/worker';
import { countFile, type FileCount } from './logic';

export type CountReply = { ok: true; count: FileCount } | { ok: false; error: ErrorDescription };

/**
 * Counts one PDF in the worker and returns only the summary, never the
 * pages. A refusal comes back as data: a ToolError thrown across the worker
 * boundary would lose its detail.
 */
async function count(data: Uint8Array): Promise<CountReply> {
  try {
    const geometry = await readGeometry(data);
    return { ok: true, count: countFile(geometry.pages, geometry.encrypted) };
  } catch (error) {
    return { ok: false, error: describeError(error) };
  }
}

const api = { count };
export type CountWorkerApi = typeof api;
exposeWorker(api);
