import { isToolError } from '@/lib/errors';
import { exposeWorker, transfer } from '@/lib/worker';
import { csvToWorkbooks, type WorkbookFile } from './logic';
import type { Options } from './options';

export type BuildOutcome = {
  files: WorkbookFile[];
  /** A ToolError loses its detail crossing out of a worker, so it travels as data. */
  failure?: { message: string; detail?: string };
};

const api = {
  /** Reads the files and writes the workbook here, so the page stays responsive. */
  async build(files: { name: string; blob: Blob }[], options: Options): Promise<BuildOutcome> {
    try {
      const inputs = [];
      for (const file of files) {
        inputs.push({ name: file.name, bytes: new Uint8Array(await file.blob.arrayBuffer()) });
      }
      const out = await csvToWorkbooks(inputs, options);
      return transfer(
        { files: out },
        out.map((entry) => entry.bytes.buffer as ArrayBuffer),
      );
    } catch (error) {
      if (!isToolError(error)) throw error;
      return { files: [], failure: { message: error.message, detail: error.detail } };
    }
  },
};

export type BuildWorkerApi = typeof api;

exposeWorker(api);
