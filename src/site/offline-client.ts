'use client';

import { useSyncExternalStore } from 'react';

/**
 * The page's side of offline support: registers the service worker
 * (src/sw/sw.js), tells it which page is open so it can be saved, and keeps
 * what it reports in a small store that components subscribe to.
 *
 * The worker is registered in production builds only. In development there is
 * no /sw.js, and any worker left behind by a production build served on the
 * same port is removed so it cannot serve stale pages to the dev server.
 */

export type PageStatus = {
  /** The page and every script, style and font it needs are saved. */
  saved: boolean;
  /** For each engine the page's tool uses: is it saved too? */
  engines: Readonly<Record<string, boolean>>;
};

export type SavedPage = { path: string; title: string };

export type OfflineState = {
  /** `navigator.onLine`. False is reliable; true only means "probably". */
  online: boolean;
  /** A script this page needed is gone from the server: a newer build is live. */
  stale: boolean;
  /** Status of pages reported in this session, by path. */
  statuses: Readonly<Record<string, PageStatus>>;
  /** Changes whenever the saved set may have changed. */
  revision: number;
};

type Command =
  | { type: 'visit'; path: string }
  | { type: 'status'; path: string }
  | { type: 'list' }
  | { type: 'forget' };

const SERVER_STATE: OfflineState = { online: true, stale: false, statuses: {}, revision: 0 };

let state = SERVER_STATE;
let started = false;
let currentPath = '';
/**
 * Whether the worker could be registered at all. It cannot in some private
 * windows, or when the browser refuses storage; then every question to it
 * resolves to null at once instead of waiting for a worker that never comes.
 */
let registered: Promise<boolean> = Promise.resolve(false);
const listeners = new Set<() => void>();

function update(patch: Partial<OfflineState>): void {
  state = { ...state, ...patch };
  for (const listener of listeners) listener();
}

export const offlineStore = {
  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
  get: () => state,
  getServerSnapshot: () => SERVER_STATE,
};

export function useOfflineState(): OfflineState {
  return useSyncExternalStore(
    offlineStore.subscribe,
    offlineStore.get,
    offlineStore.getServerSnapshot,
  );
}

/** Whether this build and this browser can save pages for offline use. */
export function offlineSupported(): boolean {
  return (
    process.env.NODE_ENV === 'production' &&
    typeof navigator !== 'undefined' &&
    'serviceWorker' in navigator
  );
}

function after<T>(ms: number, value: T): Promise<T> {
  return new Promise((resolve) => setTimeout(() => resolve(value), ms));
}

/**
 * Sends one command to the worker and resolves with its reply, or null.
 *
 * `installWaitMs` bounds the wait for a worker that is still installing. A
 * visit report can wait as long as it takes (the first install downloads the
 * shell, which is slow on a poor connection); something on screen cannot.
 */
export async function askWorker<T>(
  command: Command,
  { installWaitMs = Infinity, replyWaitMs = 120_000 } = {},
): Promise<T | null> {
  if (!offlineSupported()) return null;
  startOffline();
  try {
    if (!(await registered)) return null;
    const ready = navigator.serviceWorker.ready;
    const registration = await (Number.isFinite(installWaitMs)
      ? Promise.race([ready, after(installWaitMs, null)])
      : ready);
    // Always the worker that is active now: after an update it is a new one.
    const worker = registration?.active;
    if (!worker) return null;
    return await new Promise<T | null>((resolve) => {
      const channel = new MessageChannel();
      const timer = setTimeout(() => resolve(null), replyWaitMs);
      channel.port1.onmessage = (event: MessageEvent<(T & { error?: boolean }) | null>) => {
        clearTimeout(timer);
        resolve(event.data && !event.data.error ? event.data : null);
      };
      worker.postMessage(command, [channel.port2]);
    });
  } catch {
    return null;
  }
}

function record(path: string, status: PageStatus | null): void {
  if (!status) return;
  update({
    statuses: { ...state.statuses, [path]: { saved: status.saved, engines: status.engines } },
    revision: state.revision + 1,
  });
}

/**
 * Tells the worker the page at `path` is open, so it saves it. Waits until the
 * browser is idle: saving must never compete with the page's own loading.
 */
export function reportVisit(path: string): void {
  currentPath = path;
  if (!offlineSupported()) return;
  const send = () => {
    if (currentPath !== path) return;
    void askWorker<PageStatus>({ type: 'visit', path }).then((status) => record(path, status));
  };
  if (typeof requestIdleCallback === 'function') requestIdleCallback(send, { timeout: 2000 });
  else setTimeout(send, 600);
}

export function listSavedPages(): Promise<SavedPage[]> {
  return askWorker<{ pages: SavedPage[] }>({ type: 'list' }, { installWaitMs: 5000 }).then(
    (reply) => reply?.pages ?? [],
  );
}

/** Removes every saved copy. */
export async function forgetSavedPages(): Promise<void> {
  await askWorker({ type: 'forget' });
  update({ statuses: {}, revision: state.revision + 1 });
}

/** Wires everything up. Called once, from the site header. */
export function startOffline(): void {
  if (started || typeof window === 'undefined') return;
  started = true;

  update({ online: navigator.onLine });
  window.addEventListener('online', () => update({ online: true }));
  window.addEventListener('offline', () => update({ online: false }));

  if (!('serviceWorker' in navigator)) return;
  if (process.env.NODE_ENV !== 'production') {
    void navigator.serviceWorker
      .getRegistrations()
      .then((registrations) => registrations.forEach((registration) => registration.unregister()))
      .catch(() => undefined);
    return;
  }

  navigator.serviceWorker.addEventListener('message', (event: MessageEvent<{ type?: string }>) => {
    if (event.data?.type === 'offline-stale') {
      update({ stale: true });
    } else if (event.data?.type === 'offline-changed') {
      // An engine finished saving, or copies were removed: ask again.
      const path = currentPath;
      void askWorker<PageStatus>({ type: 'status', path }).then((status) => record(path, status));
    }
  });

  registered = new Promise((resolve) => {
    const register = () => {
      navigator.serviceWorker
        // `none`: always ask the server for sw.js itself, never the HTTP cache.
        .register('/sw.js', { scope: '/', updateViaCache: 'none' })
        .then(
          () => resolve(true),
          () => resolve(false),
        );
    };
    // After the page has loaded: registering must not compete with it.
    if (document.readyState === 'complete') register();
    else window.addEventListener('load', register, { once: true });
  });
}
