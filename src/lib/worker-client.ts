/**
 * The page side of `@/lib/worker`: starts a tool's worker and calls into it.
 * Comlink itself loads with the first run (worker-comlink.ts).
 */
import type { Remote } from 'comlink';
import { abortError, ToolError } from './errors';
import { comlinkNow, loadComlink } from './worker-comlink';
import { s } from '@/strings/worker';

export type WorkerClient<T> = {
  /**
   * Runs a call that can be cancelled. Aborting the signal terminates the
   * worker (the only way to stop synchronous compute) and rejects with an
   * AbortError; the next call starts a fresh worker.
   *
   * The worker is started at once; the call is sent as soon as the page has
   * the messaging code (loaded with the first run, at once after that).
   *
   * The promise always settles. A worker that fails to load, throws, crashes
   * or sends an unreadable message rejects every call in flight with a
   * ToolError. So does a worker stopped because another call on the same
   * client was cancelled. `terminate()` rejects them with an AbortError.
   */
  run<R>(call: (api: Remote<T>) => Promise<R>, signal?: AbortSignal): Promise<R>;
  /** Stops the worker and frees its memory. Safe to call repeatedly. */
  terminate(): void;
};

export type WorkerClientOptions = {
  /**
   * Milliseconds of inactivity after the last call settles before the worker is
   * terminated to free its memory. Defaults to 60 seconds. Pass `0` for a
   * worker that holds session state across calls and manages its own lifetime.
   */
  idleMs?: number;
};

const DEFAULT_IDLE_MS = 60_000;

// One shared pagehide listener for every auto-reclaiming client on the page.
// Callbacks are only registered while their worker is alive, so idle clients
// retain nothing here.
const idleReclaimers = new Set<() => void>();
let pagehideBound = false;

function ensurePagehideListener() {
  if (pagehideBound || typeof window === 'undefined') return;
  pagehideBound = true;
  window.addEventListener('pagehide', () => {
    for (const reclaim of [...idleReclaimers]) reclaim();
  });
}

export function createWorkerClient<T>(
  spawn: () => Worker,
  options?: WorkerClientOptions,
): WorkerClient<T> {
  const idleMs = options?.idleMs ?? DEFAULT_IDLE_MS;
  let worker: Worker | null = null;
  let remote: Remote<T> | null = null;
  let idleTimer: ReturnType<typeof setTimeout> | null = null;
  // Comlink never answers a call whose worker has gone, so every call in
  // flight is tracked here and rejected when the worker stops. A call whose
  // own signal has aborted is cancelled, not interrupted, whichever call's
  // abort listener happened to stop the worker first.
  const inFlight = new Map<(error: Error) => void, AbortSignal | undefined>();

  function clearIdleTimer() {
    if (idleTimer !== null) {
      clearTimeout(idleTimer);
      idleTimer = null;
    }
  }

  function reclaimIfIdle() {
    if (inFlight.size === 0 && worker) stop(abortError());
  }

  function scheduleIdle() {
    if (idleMs <= 0 || !worker || inFlight.size > 0) return;
    clearIdleTimer();
    idleTimer = setTimeout(() => {
      idleTimer = null;
      reclaimIfIdle();
    }, idleMs);
  }

  function stop(reason: Error) {
    clearIdleTimer();
    idleReclaimers.delete(reclaimIfIdle);
    worker?.terminate();
    worker = null;
    remote = null;
    const pending = [...inFlight];
    inFlight.clear();
    for (const [reject, signal] of pending) reject(signal?.aborted ? abortError() : reason);
  }

  /** The running worker, started if there is none. Throws a ToolError if it cannot start. */
  function ensureWorker(): Worker {
    if (worker) return worker;
    let spawned: Worker;
    try {
      spawned = spawn();
    } catch (cause) {
      throw new ToolError(s.unavailable, { cause });
    }
    // Fired when the script cannot be loaded, throws, or runs out of memory.
    spawned.addEventListener('error', (event) => {
      if (worker !== spawned) return;
      event.preventDefault();
      stop(new ToolError(s.stopped, { detail: s.stoppedDetail, cause: errorOf(event) }));
    });
    spawned.addEventListener('messageerror', () => {
      if (worker === spawned) stop(new ToolError(s.garbled, { detail: s.stoppedDetail }));
    });
    worker = spawned;
    if (idleMs > 0) {
      ensurePagehideListener();
      idleReclaimers.add(reclaimIfIdle);
    }
    return spawned;
  }

  return {
    run<R>(call: (api: Remote<T>) => Promise<R>, signal?: AbortSignal): Promise<R> {
      if (signal?.aborted) return Promise.reject(abortError());
      clearIdleTimer();
      return new Promise<R>((resolve, reject) => {
        let settled = false;
        const finish = (settle: () => void) => {
          if (settled) return;
          settled = true;
          inFlight.delete(fail);
          signal?.removeEventListener('abort', onAbort);
          settle();
          if (inFlight.size === 0) scheduleIdle();
        };
        const fail = (error: Error) => finish(() => reject(error));
        const onAbort = () => {
          fail(abortError());
          stop(new ToolError(s.interrupted, { detail: s.interruptedDetail }));
        };
        inFlight.set(fail, signal);
        signal?.addEventListener('abort', onAbort, { once: true });
        let spawned: Worker;
        try {
          spawned = ensureWorker();
        } catch (error) {
          fail(asError(error));
          return;
        }
        const send = (comlink: NonNullable<ReturnType<typeof comlinkNow>>) => {
          // Stopped, cancelled or failed while the messaging code loaded: `stop` settled it.
          if (settled || worker !== spawned) return;
          let pending: Promise<R>;
          try {
            remote ??= comlink.wrap<T>(spawned);
            pending = call(remote);
          } catch (error) {
            fail(asError(error));
            return;
          }
          pending.then(
            (value) => finish(() => resolve(value)),
            (error: unknown) => fail(asError(error)),
          );
        };
        const comlink = comlinkNow();
        if (comlink) send(comlink);
        else {
          loadComlink().then(send, (cause: unknown) =>
            fail(new ToolError(s.notLoaded, { detail: s.notLoadedDetail, cause })),
          );
        }
      });
    },
    terminate() {
      stop(abortError());
    },
  };
}

function asError(error: unknown): Error {
  return error instanceof Error ? error : new Error(String(error));
}

function errorOf(event: Event): unknown {
  const { error, message } = event as Partial<ErrorEvent>;
  return error ?? message;
}
