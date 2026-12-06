import { exposeWorker } from '@/lib/worker';
import { buildSprite } from './logic';

// svgo is synchronous: run here, a large icon set never freezes the page, and a newer request can cancel it.
const api = { buildSprite };

export type SpriteWorkerApi = typeof api;

exposeWorker(api);
