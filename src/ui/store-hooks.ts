'use client';

import { useSyncExternalStore } from 'react';
import type { Store } from '@/lib/storage';

/*
 * The two hooks the site chrome needs on every page. They live apart from
 * hooks.ts so that the root layout does not pull in the field and URL-state
 * machinery that only tools use.
 */

const noop = () => () => undefined;

/** False during server render and hydration, true afterwards. */
export function useMounted(): boolean {
  return useSyncExternalStore(
    noop,
    () => true,
    () => false,
  );
}

/** Subscribes a component to a localStorage-backed store. */
export function useStore<T>(store: Store<T>): T {
  return useSyncExternalStore(store.subscribe, store.get, store.getServerSnapshot);
}
