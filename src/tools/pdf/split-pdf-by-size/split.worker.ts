import { describeError, type ErrorDescription } from '@/lib/errors';
import { exposeWorker, transfer } from '@/lib/worker';
import { splitBySize, type NamedPart } from './logic';
import type { Options } from './options';

export type SplitReply = { ok: true; parts: NamedPart[] } | { ok: false; error: ErrorDescription };

/**
 * pdf-lib parses and saves on the thread that calls it, and finding each part
 * means saving several trial files, so the work runs here. A refusal comes back
 * as data: a ToolError thrown across the worker boundary would lose its detail.
 */
async function split(
  data: Uint8Array<ArrayBuffer>,
  fileName: string,
  options: Options,
  onProgress: (done: number, total: number) => void,
): Promise<SplitReply> {
  try {
    const parts = await splitBySize(data, fileName, options, { onProgress });
    return transfer(
      { ok: true, parts },
      parts.map((part) => part.data.buffer),
    );
  } catch (error) {
    return { ok: false, error: describeError(error) };
  }
}

const api = { split };
export type SplitWorkerApi = typeof api;
exposeWorker(api);
