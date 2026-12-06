import { storageKey } from '@/lib/storage';

/**
 * Whether an error caught around a tool means its code never arrived, as
 * opposed to a bug in the tool. Only the first is worth telling the visitor to
 * check their connection for.
 *
 * Matched on the exact signatures that loaders produce, never on loose words:
 * an ordinary error such as "Cannot read properties of undefined (reading
 * 'payload')" or "Invalid download name" contains "load" too.
 */
const LOAD_FAILURE =
  /^(?:Failed to load chunk |Loading (?:CSS )?chunk \S+ failed|(?:Failed to fetch|error loading) dynamically imported module\b|Importing a module script failed\b)/;

const CHUNK_RELOAD_KEY = storageKey('chunk-reload');
const CHUNK_RELOAD_WINDOW_MS = 60_000;

export function isLoadFailure(error: unknown): boolean {
  return (
    error instanceof Error && (error.name === 'ChunkLoadError' || LOAD_FAILURE.test(error.message))
  );
}

export const pageNavigation = {
  reload(): void {
    window.location.reload();
  },
};

/**
 * Reloads at most once per path within 60 seconds when a stale deployment's
 * chunk is gone from the server. Never reloads while offline, and never
 * reloads if sessionStorage cannot be read or written (guaranteeing no loop).
 */
export function attemptChunkReload(
  pathname: string,
  now = Date.now(),
  reload: () => void = () => pageNavigation.reload(),
): boolean {
  if (typeof window === 'undefined' || !navigator.onLine) return false;
  try {
    const store = window.sessionStorage;
    const raw = store.getItem(CHUNK_RELOAD_KEY);
    if (raw) {
      try {
        const record = JSON.parse(raw) as { path?: unknown; at?: unknown } | null;
        if (
          record &&
          record.path === pathname &&
          typeof record.at === 'number' &&
          now - record.at < CHUNK_RELOAD_WINDOW_MS
        ) {
          return false;
        }
      } catch {
        // Corrupt entry: overwrite below.
      }
    }
    store.setItem(CHUNK_RELOAD_KEY, JSON.stringify({ path: pathname, at: now }));
  } catch {
    return false;
  }
  reload();
  return true;
}
