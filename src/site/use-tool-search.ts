'use client';

import { useMemo, useState } from 'react';
import { categories, getCategory } from '@/content/categories';
import { toolPath } from '@/lib/tool-path';
import { useStore } from '@/ui/store-hooks';
import type { SearchRow } from './search-answer';
import type { ResultItem } from './SearchResults';
import { useSearchEngine, type SearchEngine } from './search-client';
import { favoritesStore, recentsStore } from './user-data';
import { s } from '@/strings/site/search';

export type ToolSearch = {
  items: ResultItem[];
  status: 'idle' | 'loading' | 'ready' | 'error';
  /**
   * Said above the results when no tool matched every word: "Nothing matches
   * all of “mp4 to mp4x”." Empty otherwise.
   */
  notice: string;
  /** What the live region says once results are in. */
  announcement: string;
};

/** Where "Browse all categories" goes: the category list on the home page. */
export const ALL_CATEGORIES_HREF = '/#categories-heading';

function categoryOf(id: string): string {
  return id.split('/')[0] ?? '';
}

function rowItem(
  row: SearchRow,
  engine: SearchEngine,
  expand: () => void,
  toolGroup: string,
): ResultItem | null {
  switch (row.type) {
    case 'tool': {
      const doc = engine.byId.get(row.id);
      if (!doc) return null;
      return {
        key: doc.id,
        href: toolPath(doc.id),
        title: doc.title,
        description: doc.description,
        category: categoryOf(doc.id),
        group: row.closest ? s.closestMatches : s.tools,
      };
    }
    case 'not-yet': {
      const target = row.closest;
      if ('tool' in target) {
        const doc = engine.byId.get(target.tool);
        if (!doc) return null;
        return {
          key: `not-yet:${row.entry.key}`,
          href: toolPath(doc.id),
          title: s.notHereYet(row.entry.title),
          description: s.closestTool(doc.title),
          category: categoryOf(doc.id),
        };
      }
      const category = getCategory(target.category);
      return {
        key: `not-yet:${row.entry.key}`,
        href: `/${category.id}/`,
        title: s.notHereYet(row.entry.title),
        description: s.closestCategory(category.name),
        category: category.id,
      };
    }
    case 'category': {
      const category = getCategory(row.id);
      return {
        key: `category:${category.id}`,
        href: `/${category.id}/`,
        title: s.allInCategory(row.count, category.name),
        description: category.blurb,
        category: category.id,
        group: s.categories,
      };
    }
    case 'more':
      return { key: 'more', href: '', title: s.showMore(row.count), group: toolGroup, run: expand };
    case 'browse':
      return {
        key: 'browse',
        href: ALL_CATEGORIES_HREF,
        title: s.browseAllCategories,
        description: s.everyCategory,
        group: s.categories,
      };
  }
}

/**
 * Results for the search box: matches for the query, or (with no query) the
 * visitor's favorites and recent tools followed by the categories.
 */
export function useToolSearch(query: string, enabled: boolean): ToolSearch {
  const trimmed = query.trim();
  // After a failed load, what the visitor types next tries again.
  const engineState = useSearchEngine(enabled, trimmed);
  const favorites = useStore(favoritesStore);
  const recents = useStore(recentsStore);
  // "Show N more" opens the rest in place, for this query only.
  const [expandedFor, setExpandedFor] = useState<string | null>(null);
  const expanded = expandedFor === trimmed;

  const result = useMemo(() => {
    const engine = engineState.engine;
    if (trimmed) {
      if (!engine) return { items: [], notice: '', toolCount: 0 };
      const view = engine.view(trimmed, expanded);
      const toolGroup = view.exact ? s.tools : s.closestMatches;
      const expand = () => setExpandedFor(trimmed);
      // The best three stand out, as the best three tools for a file do. Only
      // when they answer the whole query: a closest match is a guess.
      let ranked = 0;
      const items = view.rows.flatMap((row) => {
        const item = rowItem(row, engine, expand, toolGroup);
        if (!item) return [];
        const best = view.exact && row.type === 'tool' && !row.closest && ranked < 3;
        return [best ? { ...item, rank: ++ranked } : item];
      });
      const notice = view.exact
        ? ''
        : view.wordCount > 1
          ? s.nothingMatchesAll(trimmed)
          : s.nothingMatches(trimmed);
      return { items, notice, toolCount: view.toolCount };
    }

    const pinned = (list: typeof favorites, group: string, max: number): ResultItem[] =>
      list.slice(0, max).map((item) => ({
        key: `${group}:${item.id}`,
        href: toolPath(item.id),
        title: engine?.byId.get(item.id)?.title ?? item.title,
        description: engine?.byId.get(item.id)?.description,
        category: categoryOf(item.id),
        group,
      }));
    const favoriteIds = new Set(favorites.map((item) => item.id));
    const items: ResultItem[] = [
      ...pinned(favorites, s.favorites, 6),
      ...pinned(
        recents.filter((item) => !favoriteIds.has(item.id)),
        s.recent,
        6,
      ),
      ...categories.map((category) => ({
        key: `category:${category.id}`,
        href: `/${category.id}/`,
        title: category.name,
        description: category.blurb,
        category: category.id,
        group: s.browse,
      })),
    ];
    return { items, notice: '', toolCount: 0 };
  }, [engineState.engine, expanded, favorites, recents, trimmed]);

  return {
    items: result.items,
    status: engineState.status,
    notice: result.notice,
    // A category answer can hold no tool rows; it is still one result, not none.
    announcement: result.notice || s.results(result.toolCount || result.items.length),
  };
}
