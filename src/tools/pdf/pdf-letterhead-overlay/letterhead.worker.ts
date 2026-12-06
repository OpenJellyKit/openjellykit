import { describeError, type ErrorDescription } from '@/lib/errors';
import { exposeWorker, transfer } from '@/lib/worker';
import { applyLetterhead, type LetterheadInput } from './logic';
import type { Options } from './options';

export type LetterheadReply =
  { ok: true; bytes: Uint8Array<ArrayBuffer> } | { ok: false; error: ErrorDescription };

/**
 * pdf-lib parses and writes on the calling thread, so it runs here. A refusal
 * comes back as data: a ToolError thrown across the boundary loses its detail.
 */
async function apply(
  document: LetterheadInput,
  letterhead: LetterheadInput,
  options: Options,
  onPage: (done: number, total: number) => void,
): Promise<LetterheadReply> {
  try {
    const bytes = await applyLetterhead(document, letterhead, options, { onPage });
    return transfer({ ok: true as const, bytes }, [bytes.buffer]);
  } catch (error) {
    return { ok: false, error: describeError(error) };
  }
}

const api = { apply };
export type LetterheadWorkerApi = typeof api;
exposeWorker(api);
