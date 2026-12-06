/**
 * The worker side of `@/lib/worker`. Comlink is imported statically here: a
 * worker must be listening before the page's first message arrives, and the
 * marks `transfer` makes on its replies must apply at once. Only worker
 * bundles import this module, so the pages themselves load Comlink on first
 * use (see worker-comlink.ts).
 */
import * as comlink from 'comlink';
import { provideComlink } from './worker-comlink';

provideComlink(comlink);

/** Call once at the bottom of a `*.worker.ts` file. */
export function exposeWorker(api: unknown): void {
  comlink.expose(api);
}
