import { isToolError } from '@/lib/errors';
import { exposeWorker, transfer } from '@/lib/worker';
import { extractZip, type ExtractedFile } from './logic';

export type ExtractOutcome = {
  files: ExtractedFile[];
  /**
   * An error loses its detail line on the way out of a worker, so an expected
   * failure travels as data and becomes a ToolError again on the page.
   */
  failure?: { message: string; detail?: string };
};

const api = {
  /**
   * Reads and unpacks an archive. Doing both here means the page never holds
   * the archive's bytes, cannot be frozen by a hostile file, and stops all of
   * the work at once by ending the worker.
   */
  async extract(file: Blob): Promise<ExtractOutcome> {
    try {
      const files = await extractZip(new Uint8Array(await file.arrayBuffer()));
      // Moved to the page, not copied: every file has a buffer of its own.
      return transfer(
        { files },
        files.map((entry) => entry.data.buffer),
      );
    } catch (error) {
      if (!isToolError(error)) throw error;
      return { files: [], failure: { message: error.message, detail: error.detail } };
    }
  },
};

export type ExtractWorkerApi = typeof api;

exposeWorker(api);
