import { isToolError } from '@/lib/errors';
import { exposeWorker } from '@/lib/worker';
import { bookFiles, readEpub, type TextFile } from './logic';
import type { Options } from './options';

export type EpubOutcome = {
  files: TextFile[];
  /** A ToolError loses its detail on the way out of a worker, so it travels as data. */
  failure?: { message: string; detail?: string };
};

const api = {
  /**
   * Unpacks and converts the whole book here, so a large or hostile file can neither freeze the
   * page nor outlive a cancel: cancelling ends the worker.
   */
  async convert(file: Blob, name: string, options: Options): Promise<EpubOutcome> {
    try {
      const book = await readEpub(new Uint8Array(await file.arrayBuffer()), options.format);
      return { files: bookFiles(book, options, name) };
    } catch (error) {
      if (!isToolError(error)) throw error;
      return { files: [], failure: { message: error.message, detail: error.detail } };
    }
  },
};

export type EpubWorkerApi = typeof api;

exposeWorker(api);
