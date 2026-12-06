import { readGeometry, type PdfGeometry } from '@/engines/pdf-geometry';
import { describeError, type ErrorDescription } from '@/lib/errors';
import { exposeWorker } from '@/lib/worker';

export type GeometryReply =
  { ok: true; geometry: PdfGeometry } | { ok: false; error: ErrorDescription };

/**
 * Reads in the worker, and returns a refusal as data: a ToolError thrown
 * across the worker boundary would lose its detail.
 */
async function read(data: Uint8Array): Promise<GeometryReply> {
  try {
    return { ok: true, geometry: await readGeometry(data) };
  } catch (error) {
    return { ok: false, error: describeError(error) };
  }
}

const api = { read };
export type GeometryWorkerApi = typeof api;
exposeWorker(api);
