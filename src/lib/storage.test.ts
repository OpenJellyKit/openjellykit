// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type * as StorageExports from './storage';

type StorageModule = typeof StorageExports;

let storage: StorageModule;

beforeEach(async () => {
  // Each test gets a fresh module, so "told once per visit" starts over.
  vi.resetModules();
  storage = await import('./storage');
  window.localStorage.clear();
});

afterEach(() => {
  vi.restoreAllMocks();
});

function refuseWrites() {
  return vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
    throw new DOMException('full', 'QuotaExceededError');
  });
}

describe('storageKey', () => {
  it('uses the prefix the site config declares', async () => {
    const { siteConfig } = await import('@/site.config');
    expect(storage.storageKey('n')).toBe(`${siteConfig.storagePrefix}.n`);
  });
});

describe('createStore', () => {
  it('saves and reads back', () => {
    const store = storage.createStore('n', 0);
    expect(store.set(5)).toBe(true);
    expect(store.get()).toBe(5);
    expect(window.localStorage.getItem(storage.storageKey('n'))).toBe('5');
  });

  it('keeps a refused value in memory for the visit and says it was not saved', () => {
    const store = storage.createStore('n', 0);
    store.set(1);
    refuseWrites();
    expect(store.set(5)).toBe(false);
    expect(store.get()).toBe(5);
    expect(store.get()).toBe(5);
    expect(store.set((current) => current + 1)).toBe(false);
    expect(store.get()).toBe(6);
  });

  it('keeps a refused value when storage is blocked entirely', () => {
    const store = storage.createStore('n', 0);
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new DOMException('blocked', 'SecurityError');
    });
    refuseWrites();
    expect(store.set(7)).toBe(false);
    expect(store.get()).toBe(7);
  });

  it('saves again once storage accepts writes', () => {
    const store = storage.createStore('n', 0);
    const refusal = refuseWrites();
    store.set(5);
    refusal.mockRestore();
    expect(store.set(8)).toBe(true);
    expect(window.localStorage.getItem(storage.storageKey('n'))).toBe('8');
    window.localStorage.setItem(storage.storageKey('n'), '9');
    expect(store.get()).toBe(9);
  });

  it('notifies subscribers of a refused value', () => {
    const store = storage.createStore('n', 0);
    const listener = vi.fn();
    store.subscribe(listener);
    refuseWrites();
    store.set(3);
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it('follows another tab once it writes the key', () => {
    const store = storage.createStore('n', 0);
    const unsubscribe = store.subscribe(() => {});
    const refusal = refuseWrites();
    store.set(3);
    refusal.mockRestore();
    window.localStorage.setItem(storage.storageKey('n'), '4');
    window.dispatchEvent(new StorageEvent('storage', { key: storage.storageKey('n') }));
    expect(store.get()).toBe(4);
    unsubscribe();
  });

  it('forgets refused values when everything is erased', () => {
    const store = storage.createStore('n', 0);
    refuseWrites();
    store.set(3);
    storage.clearAllSiteStorage();
    expect(store.get()).toBe(0);
  });
});

describe('favorites when storage is full', () => {
  it('shows the new favorite for the rest of the visit', async () => {
    const { favoritesStore, toggleFavorite } = await import('@/site/user-data');
    favoritesStore.set([{ id: 'calc/a', title: 'A' }]);
    refuseWrites();
    expect(toggleFavorite({ id: 'calc/b', title: 'B' })).toBe(true);
    expect(favoritesStore.get().map((item) => item.id)).toEqual(['calc/b', 'calc/a']);
  });
});

describe('onSaveFailure', () => {
  it('tells listeners once per visit', () => {
    const listener = vi.fn();
    storage.onSaveFailure(listener);
    const a = storage.createStore('a', 0);
    const b = storage.createStore('b', 0);
    refuseWrites();
    a.set(1);
    b.set(2);
    a.set(3);
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it('tells a listener that arrives after the failure', () => {
    refuseWrites();
    storage.createStore('a', 0).set(1);
    const late = vi.fn();
    storage.onSaveFailure(late);
    expect(late).toHaveBeenCalledTimes(1);
    const later = vi.fn();
    storage.onSaveFailure(later);
    expect(later).not.toHaveBeenCalled();
  });

  it('says nothing while writes succeed', () => {
    const listener = vi.fn();
    storage.onSaveFailure(listener);
    storage.createStore('a', 0).set(1);
    expect(listener).not.toHaveBeenCalled();
  });
});

describe('sameShapeAs', () => {
  it('keeps a stored value of the fallback’s shape', () => {
    expect(storage.sameShapeAs(5)(12)).toBe(12);
    expect(storage.sameShapeAs('a')('b')).toBe('b');
    expect(storage.sameShapeAs(false)(true)).toBe(true);
    expect(storage.sameShapeAs<string[]>([])(['x'])).toEqual(['x']);
    expect(storage.sameShapeAs({ size: 1, mode: 'a' })({ size: 3, mode: 'b', extra: 1 })).toEqual({
      size: 3,
      mode: 'b',
      extra: 1,
    });
    expect(storage.sameShapeAs<string | null>(null)(null)).toBeNull();
  });

  it('falls back when the type changed between releases or the entry is corrupt', () => {
    expect(storage.sameShapeAs(5)('fast')).toBe(5);
    expect(storage.sameShapeAs(true)('yes')).toBe(true);
    expect(storage.sameShapeAs('a')(null)).toBe('a');
    expect(storage.sameShapeAs<string[]>(['d'])({ 0: 'x' })).toEqual(['d']);
    expect(storage.sameShapeAs({ size: 1 })([1])).toEqual({ size: 1 });
    expect(storage.sameShapeAs({ size: 1 })(null)).toEqual({ size: 1 });
    expect(storage.sameShapeAs({ size: 1, mode: 'a' })({ size: '3', mode: 'b' })).toEqual({
      size: 1,
      mode: 'a',
    });
    expect(storage.sameShapeAs({ size: 1, mode: 'a' })({ size: 3 })).toEqual({
      size: 1,
      mode: 'a',
    });
  });

  it('keeps what replaced a fallback of null or undefined, which says nothing of the type', () => {
    expect(storage.sameShapeAs<string | null>(null)('chosen')).toBe('chosen');
    expect(storage.sameShapeAs<{ last: string | null }>({ last: null })({ last: 'a' })).toEqual({
      last: 'a',
    });
    // JSON drops a key whose value is undefined, so it may be missing.
    const optional = storage.sameShapeAs<{ size: number; last?: string }>({
      size: 1,
      last: undefined,
    });
    expect(optional({ size: 2 })).toEqual({ size: 2 });
    expect(optional({ size: 2, last: 'a' })).toEqual({ size: 2, last: 'a' });
    // A key the fallback gives as null was written by every release: still required.
    expect(storage.sameShapeAs<{ last: string | null }>({ last: null })({})).toEqual({
      last: null,
    });
  });

  it('a preference that starts as null is read back after a reload', () => {
    const first = storage.createStore<string | null>('last', null, storage.sameShapeAs(null));
    first.set('chosen');
    // A new page: a new store over the same storage.
    const reloaded = storage.createStore<string | null>('last', null, storage.sameShapeAs(null));
    expect(reloaded.get()).toBe('chosen');
  });

  it('makes a store read a wrongly typed entry as its fallback', () => {
    window.localStorage.setItem(storage.storageKey('count'), JSON.stringify('fast'));
    const store = storage.createStore('count', 5, storage.sameShapeAs(5));
    expect(store.get()).toBe(5);
    store.set(8);
    expect(store.get()).toBe(8);
  });
});
