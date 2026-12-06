import { exposeWorker } from '@/lib/worker';
import { formatMarkdown } from './logic';

// Prettier's Markdown printer slows sharply on long documents, so it runs here where it can be stopped.
const api = { formatMarkdown };

export type FormatWorkerApi = typeof api;

exposeWorker(api);
