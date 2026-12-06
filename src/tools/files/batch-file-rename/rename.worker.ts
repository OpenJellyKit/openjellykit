import { exposeWorker } from '@/lib/worker';
import { planRenames } from './logic';

/**
 * A regular expression the person writes can take forever on a name, so the
 * plan is worked out here, where the page can stop it.
 */
const api = { planRenames };

export type RenameWorkerApi = typeof api;

exposeWorker(api);
