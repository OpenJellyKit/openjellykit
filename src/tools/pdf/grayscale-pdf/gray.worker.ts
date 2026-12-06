import { describeError, type ErrorDescription } from '@/lib/errors';
import { exposeWorker, transfer } from '@/lib/worker';
import { grayOverlay } from './logic';

export type GrayReply =
  { ok: true; bytes: Uint8Array<ArrayBuffer> } | { ok: false; error: ErrorDescription };

/**
 * pdf-lib parses and writes on the calling thread, so it runs here. A refusal
 * comes back as data: a ToolError thrown across the boundary loses its detail.
 */
async function overlay(
  data: Uint8Array,
  onPage: (done: number, total: number) => void,
): Promise<GrayReply> {
  try {
    const bytes = await grayOverlay(data, { onPage });
    return transfer({ ok: true as const, bytes }, [bytes.buffer]);
  } catch (error) {
    return { ok: false, error: describeError(error) };
  }
}

const api = { overlay };
export type GrayWorkerApi = typeof api;
exposeWorker(api);
