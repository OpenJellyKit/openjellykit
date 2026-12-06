/**
 * What the site remembers about a visitor, all of it in their own
 * localStorage: favorites, recently used tools and display settings.
 */
import { createStore } from '@/lib/storage';
export {
  applySettings,
  settingsStore,
  type MotionChoice,
  type PageViewChoice,
  type Settings,
  type ThemeChoice,
} from './settings-store';

const TOOL_ID = /^[a-z]+\/[a-z0-9-]+$/;
const MAX_RECENTS = 24;
const MAX_FAVORITES = 200;

export type Pinned = {
  id: string;
  /** Kept so the home page can show the name before the search index loads. */
  title: string;
};

function pinnedList(value: unknown): Pinned[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const out: Pinned[] = [];
  for (const item of value) {
    if (typeof item !== 'object' || item === null) continue;
    const { id, title } = item as Record<string, unknown>;
    if (typeof id !== 'string' || typeof title !== 'string' || !TOOL_ID.test(id) || seen.has(id))
      continue;
    seen.add(id);
    out.push({ id, title: title.slice(0, 80) });
  }
  return out;
}

const NO_PINS: Pinned[] = [];

export const favoritesStore = createStore<Pinned[]>('favorites', NO_PINS, (value) =>
  pinnedList(value).slice(0, MAX_FAVORITES),
);

export const recentsStore = createStore<Pinned[]>('recents', NO_PINS, (value) =>
  pinnedList(value).slice(0, MAX_RECENTS),
);

export function isFavorite(list: readonly Pinned[], id: string): boolean {
  return list.some((item) => item.id === id);
}

export function toggleFavorite(tool: Pinned): boolean {
  let nowFavorite = false;
  favoritesStore.set((current) => {
    if (isFavorite(current, tool.id)) return current.filter((item) => item.id !== tool.id);
    nowFavorite = true;
    return [tool, ...current].slice(0, MAX_FAVORITES);
  });
  return nowFavorite;
}

export function recordVisit(tool: Pinned): void {
  recentsStore.set((current) => {
    if (current[0]?.id === tool.id && current[0].title === tool.title) return current;
    return [tool, ...current.filter((item) => item.id !== tool.id)].slice(0, MAX_RECENTS);
  });
}
