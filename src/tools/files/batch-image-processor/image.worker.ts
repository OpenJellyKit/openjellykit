import { exposeWorker } from '@/lib/worker';
import { processImage } from './process';

const api = { processImage };

export type ImageWorkerApi = typeof api;

exposeWorker(api);
