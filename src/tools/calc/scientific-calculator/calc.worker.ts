import { exposeWorker } from '@/lib/worker';
import { evaluateExpression } from './logic';

// Evaluation runs here so that an expression which takes too long can be
// stopped by terminating the worker, without the page ever freezing.
const api = { evaluateExpression };

export type CalcWorkerApi = typeof api;

exposeWorker(api);
