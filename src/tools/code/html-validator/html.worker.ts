import { exposeWorker } from '@/lib/worker';
import { lintHtml } from './logic';

// Linting runs here so that a slow document can be stopped from the page.
const api = { lintHtml };

export type HtmlWorkerApi = typeof api;

exposeWorker(api);
