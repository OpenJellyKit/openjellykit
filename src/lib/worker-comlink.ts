/**
 * Where Comlink comes from, on each side of a worker.
 *
 * The page needs Comlink only once a tool first runs work in its worker, so
 * it is loaded then (about 1.5 KB gzip off the first load of every tool that
 * has a worker). A worker needs it as soon as it starts, to answer the page's
 * first message: `exposeWorker` (worker-expose.ts) imports it statically and
 * hands it over here, so on that side everything below is synchronous.
 *
 * `transfer` and `workerCallback` only mark a value for Comlink, and a mark is
 * read when the value is sent. A mark made before Comlink has loaded is kept
 * and applied as it loads, which is always before anything is sent: the
 * worker client sends only once `loadComlink()` has resolved.
 */
import type * as ComlinkModule from 'comlink';
import type { ProxyMarked } from 'comlink';

type Comlink = typeof ComlinkModule;

let loaded: Comlink | null = null;
let loading: Promise<Comlink> | null = null;
let early: ((comlink: Comlink) => void)[] = [];

/** Comlink, when it is already here: always in a worker, after the first run on the page. */
export function comlinkNow(): Comlink | null {
  return loaded;
}

/** Hands over a statically imported Comlink (worker side), and applies any early marks. */
export function provideComlink(comlink: Comlink): void {
  if (loaded) return;
  loaded = comlink;
  const marks = early;
  early = [];
  for (const mark of marks) mark(comlink);
}

/** Loads Comlink once. A failed load is tried again on the next call. */
export function loadComlink(): Promise<Comlink> {
  if (loaded) return Promise.resolve(loaded);
  loading ??= import('comlink').then(
    (comlink) => {
      provideComlink(comlink);
      return comlink;
    },
    (error: unknown) => {
      loading = null;
      throw error;
    },
  );
  return loading;
}

function whenLoaded(mark: (comlink: Comlink) => void): void {
  if (loaded) {
    mark(loaded);
    return;
  }
  early.push(mark);
  // Start the load now, so that a mark made long before any run is not held for long.
  loadComlink().catch(() => {});
}

/** Mark ArrayBuffers to be moved, not copied, across the worker boundary. */
export function transfer<T>(value: T, transferables: Transferable[]): T {
  whenLoaded((comlink) => comlink.transfer(value, transferables));
  return value;
}

/** Wrap a callback (such as a progress reporter) so it can be passed to a worker. */
export function workerCallback<T extends object>(callback: T): T & ProxyMarked {
  whenLoaded((comlink) => comlink.proxy(callback));
  return callback as T & ProxyMarked;
}
