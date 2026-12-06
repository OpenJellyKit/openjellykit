import { exposeWorker } from '@/lib/worker';
import {
  blobSource,
  exportCsv,
  openParquet,
  readPage,
  summarize,
  type ParquetFile,
  type ParquetSummary,
  type PreviewPage,
} from './logic';

/*
 * Parsing the footer and decoding column chunks can take seconds on a large file, so it all
 * happens here. The page sends the File with each call (it is passed by reference, not copied)
 * and an id it gave the file when it was opened; the parsed footer is kept for that id.
 */

let opened: { id: number; file: ParquetFile } | null = null;

async function load(id: number, blob: Blob): Promise<ParquetFile> {
  if (opened?.id === id) return opened.file;
  const file = await openParquet(blobSource(blob));
  opened = { id, file };
  return file;
}

const api = {
  async open(id: number, blob: Blob): Promise<ParquetSummary> {
    return summarize(await load(id, blob), blob.size);
  },
  async page(id: number, blob: Blob, start: number, count: number): Promise<PreviewPage> {
    return readPage(await load(id, blob), blobSource(blob), start, count);
  },
  async exportCsv(
    id: number,
    blob: Blob,
    onProgress: (fraction: number) => void | Promise<void>,
  ): Promise<Blob> {
    return exportCsv(await load(id, blob), blobSource(blob), { onProgress });
  },
};

export type ParquetWorkerApi = typeof api;

exposeWorker(api);
