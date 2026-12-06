import { buildLedgerPdf } from '@/engines/ledger-document';
import { exposeWorker, transfer } from '@/lib/worker';
import type { LedgerDocument } from '@/engines/ledger-document';

const api = {
  async build(doc: LedgerDocument): Promise<Uint8Array> {
    const bytes = await buildLedgerPdf(doc);
    return transfer(bytes, [bytes.buffer]);
  },
};
export type PdfWorkerApi = typeof api;
exposeWorker(api);
