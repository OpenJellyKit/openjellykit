import { isToolError } from '@/lib/errors';
import { exposeWorker } from '@/lib/worker';
import { previewWorkbook, sampleWorkbook, type WorkbookPreview } from './logic';
import type { Options } from './options';

export type PreviewOutcome =
  | { ok: true; book: WorkbookPreview }
  /** A ToolError loses its detail crossing out of a worker, so it travels as data. */
  | { ok: false; message: string; detail?: string };

async function guarded(read: () => Promise<WorkbookPreview>): Promise<PreviewOutcome> {
  try {
    return { ok: true, book: await read() };
  } catch (error) {
    if (!isToolError(error)) throw error;
    return { ok: false, message: error.message, detail: error.detail };
  }
}

const api = {
  /** Reads a workbook here, so a large one never blocks the page. */
  preview(file: Blob, values: Options['values']): Promise<PreviewOutcome> {
    return guarded(async () => previewWorkbook(new Uint8Array(await file.arrayBuffer()), values));
  },
  /** Builds the sample workbook and reads it back, exactly as an opened file would be. */
  sample(values: Options['values']): Promise<PreviewOutcome> {
    return guarded(async () => previewWorkbook(await sampleWorkbook(), values));
  },
};

export type ViewerWorkerApi = typeof api;

exposeWorker(api);
