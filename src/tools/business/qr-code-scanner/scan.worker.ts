import { decodeQrPixels } from '@/engines/qr-matrix';
import { exposeWorker } from '@/lib/worker';

const api = { decodeQrPixels };
export type ScanWorkerApi = typeof api;
exposeWorker(api);
