import { loadVendorFont } from '@/engines/pdf-compose';
import { exposeWorker, transfer } from '@/lib/worker';
import type { Board } from './logic';
import type { TemplateId } from './options';
import { boardPdf } from './pdf';

const api = {
  async pdf(template: TemplateId, board: Board) {
    const result = await boardPdf(template, board, (file) => loadVendorFont(file));
    return transfer(result, [result.bytes.buffer]);
  },
};

export type BoardWorkerApi = typeof api;
exposeWorker(api);
