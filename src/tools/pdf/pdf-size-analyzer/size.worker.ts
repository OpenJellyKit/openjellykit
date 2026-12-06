import { exposeWorker } from '@/lib/worker';
import { analyzeSize } from './logic';

const api = {
  /** Reads the file here, so a large PDF is parsed without blocking the page. */
  async analyze(file: Blob) {
    return analyzeSize(new Uint8Array(await file.arrayBuffer()));
  },
};

export type SizeWorkerApi = typeof api;

exposeWorker(api);
