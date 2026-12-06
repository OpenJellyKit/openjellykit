import { isToolError } from '@/lib/errors';
import { exposeWorker, transfer } from '@/lib/worker';
import { cleanDocument, describeMetadata, findMetadata } from './logic';
import type { Options } from './options';

export type Failure = { message: string; detail?: string };

/**
 * An error loses its detail line on the way out of a worker, so an expected
 * failure travels as data and becomes a ToolError again on the page.
 */
function failure(error: unknown): { failure: Failure } {
  if (!isToolError(error)) throw error;
  return { failure: { message: error.message, detail: error.detail } };
}

const api = {
  /** Reads the file and writes the cleaned copy, off the page so a large file cannot freeze it. */
  async clean(file: Blob, options: Options): Promise<{ bytes?: Uint8Array; failure?: Failure }> {
    try {
      const bytes = await cleanDocument(new Uint8Array(await file.arrayBuffer()), options);
      return transfer({ bytes }, [bytes.buffer]);
    } catch (error) {
      return failure(error);
    }
  },

  /** One line naming the identifying metadata the file holds. */
  async describe(file: Blob): Promise<{ text?: string; failure?: Failure }> {
    try {
      const found = await findMetadata(new Uint8Array(await file.arrayBuffer()));
      return { text: describeMetadata(found) };
    } catch (error) {
      return failure(error);
    }
  },
};

export type CleanWorkerApi = typeof api;

exposeWorker(api);
