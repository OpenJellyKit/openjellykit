/**
 * Small JSON stores on top of localStorage that React can subscribe to.
 * Reads are tolerant: missing, blocked or corrupt storage yields the fallback.
 * Changes are broadcast to other tabs through the `storage` event.
 *
 * When the browser refuses a write (storage full or blocked), the new value is
 * kept in memory for the rest of the visit, `set` returns false, and listeners
 * registered with `onSaveFailure` are told, once per visit.
 */
export type Store<T> = {
  readonly key: string;
  get(): T;
  /** True when the value was saved; false when it is kept only for this visit. */
  set(next: T | ((current: T) => T)): boolean;
  clear(): void;
  subscribe(listener: () => void): () => void;
  /** Stable snapshot for the server and for hydration. */
  getServerSnapshot(): T;
};

/**
 * `siteConfig.storagePrefix`, written out so that importing storage, which every page does,
 * does not bring the whole site config (name, tagline, description, alternate names) into the
 * code every page downloads. storage.test.ts fails if the two ever differ.
 */
const PREFIX = 'toolbox.';

export function storageKey(name: string): string {
  return `${PREFIX}${name}`;
}

/** Stores holding a value that storage refused, so that erasing everything drops it too. */
const unsavedStores = new Set<() => void>();

const failureListeners = new Set<() => void>();
let failure: 'none' | 'waiting' | 'told' = 'none';

function reportSaveFailure() {
  if (failure !== 'none') return;
  failure = 'waiting';
  tellFailure();
}

function tellFailure() {
  if (failure !== 'waiting' || failureListeners.size === 0) return;
  failure = 'told';
  for (const listener of failureListeners) listener();
}

/**
 * Calls `listener` the first time in this visit that a store could not save,
 * or straight away if that has happened and nobody has been told yet.
 */
export function onSaveFailure(listener: () => void): () => void {
  failureListeners.add(listener);
  tellFailure();
  return () => failureListeners.delete(listener);
}

export function createStore<T>(
  name: string,
  fallback: T,
  validate: (value: unknown) => T = (value) => value as T,
): Store<T> {
  const key = storageKey(name);
  const listeners = new Set<() => void>();
  let cachedRaw: string | null | undefined;
  let cachedValue: T = fallback;
  // While set, the value in memory wins over whatever storage still holds.
  let unsaved = false;

  function trustStorage() {
    unsaved = false;
    cachedRaw = undefined;
    unsavedStores.delete(drop);
  }

  function drop() {
    trustStorage();
    cachedValue = fallback;
    emit();
  }

  function keepInMemory() {
    unsaved = true;
    unsavedStores.add(drop);
    reportSaveFailure();
  }

  function read(): T {
    if (unsaved) return cachedValue;
    let raw: string | null = null;
    try {
      raw = window.localStorage.getItem(key);
    } catch {
      return cachedValue;
    }
    if (raw === cachedRaw) return cachedValue;
    cachedRaw = raw;
    if (raw === null) {
      cachedValue = fallback;
    } else {
      try {
        cachedValue = validate(JSON.parse(raw));
      } catch {
        cachedValue = fallback;
      }
    }
    return cachedValue;
  }

  function emit() {
    for (const listener of listeners) listener();
  }

  function onStorage(event: StorageEvent) {
    if (event.key !== null && event.key !== key) return;
    // Another tab wrote this key, so what storage holds is the truth again.
    if (unsaved) trustStorage();
    emit();
  }

  return {
    key,
    get: () => (typeof window === 'undefined' ? fallback : read()),
    set(next) {
      if (typeof window === 'undefined') return false;
      const value = typeof next === 'function' ? (next as (current: T) => T)(read()) : next;
      const raw = JSON.stringify(value);
      cachedValue = value;
      let saved = true;
      try {
        window.localStorage.setItem(key, raw);
        if (unsaved) trustStorage();
        cachedRaw = raw;
      } catch {
        saved = false;
        keepInMemory();
      }
      emit();
      return saved;
    },
    clear() {
      if (typeof window === 'undefined') return;
      cachedValue = fallback;
      try {
        window.localStorage.removeItem(key);
        if (unsaved) trustStorage();
        cachedRaw = null;
      } catch {
        keepInMemory();
      }
      emit();
    },
    subscribe(listener) {
      listeners.add(listener);
      if (listeners.size === 1) window.addEventListener('storage', onStorage);
      return () => {
        listeners.delete(listener);
        if (listeners.size === 0) window.removeEventListener('storage', onStorage);
      };
    },
    getServerSnapshot: () => fallback,
  };
}

/**
 * A validator for `createStore` that keeps a stored value only when it has the
 * same shape as `fallback`: the same type (a number stays a number, an array
 * an array) and, for a plain object, every key of the fallback present with a
 * value of that key's type. Anything else, such as a preference whose type
 * changed between releases, reads as the fallback. A null or undefined in the
 * fallback says nothing of the type, so any value may stand in its place (and a
 * key whose fallback is undefined may be missing, as JSON drops it). It cannot
 * know which strings a menu offers: check membership with a validator of your own.
 */
export function sameShapeAs<T>(fallback: T): (value: unknown) => T {
  return (value) => (fits(value, fallback) ? (value as T) : fallback);
}

function fits(value: unknown, model: unknown): boolean {
  if (model === null || model === undefined) return true;
  if (value === null) return false;
  if (Array.isArray(model)) return Array.isArray(value);
  if (typeof model !== typeof value) return false;
  if (typeof model !== 'object' || Array.isArray(value)) return typeof model !== 'object';
  const object = value as Record<string, unknown>;
  return Object.entries(model as Record<string, unknown>).every(
    ([key, item]) => (Object.hasOwn(object, key) || item === undefined) && fits(object[key], item),
  );
}

/** Removes every key this site has written. Used by Settings. */
export function clearAllSiteStorage(): void {
  for (const drop of [...unsavedStores]) drop();
  try {
    const doomed: string[] = [];
    for (let index = 0; index < window.localStorage.length; index += 1) {
      const key = window.localStorage.key(index);
      if (key?.startsWith(PREFIX)) doomed.push(key);
    }
    for (const key of doomed) window.localStorage.removeItem(key);
    window.dispatchEvent(new StorageEvent('storage', { key: null }));
  } catch {
    // Storage unavailable.
  }
}
