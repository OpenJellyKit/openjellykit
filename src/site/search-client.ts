'use client';

/**
 * Loads the search index on demand and keeps one copy for the session.
 * The index is a static JSON file, fetched the first time search is used, so
 * its size never touches the page bundles.
 */
import { useEffect, useState } from 'react';
import type { SearchDoc, Searcher } from '@/lib/search';
import type { SearchContext, SearchIndexFile, SearchView } from './search-answer';

export type { SearchIndexFile } from './search-answer';

export const SEARCH_INDEX_PATH = '/search-index.json';

export type SearchEngine = {
  docs: SearchDoc[];
  byId: Map<string, SearchDoc>;
  search: Searcher<SearchDoc>;
  /** What `searchView` needs: the searcher, categories and "not here yet" list. */
  context: SearchContext;
  /** The rows to show for a query (see `searchView`). */
  view: (query: string, expanded: boolean) => SearchView;
};

let pending: Promise<SearchEngine> | null = null;
let ready: SearchEngine | null = null;

async function buildEngine(): Promise<SearchEngine> {
  // The index, the matching code and the lists it ranks by all load on demand, in parallel.
  const [
    response,
    { createSearchContext, searchView },
    { synonymGroups },
    popular,
    notYet,
    content,
  ] = await Promise.all([
    fetch(SEARCH_INDEX_PATH),
    import('./search-answer'),
    import('@/content/synonyms'),
    import('@/content/popular'),
    import('@/content/not-yet'),
    import('@/content/categories'),
  ]);
  if (!response.ok) throw new Error(`Search index responded ${response.status}`);
  const file = (await response.json()) as SearchIndexFile;
  const context = createSearchContext(file, {
    synonymGroups,
    popularity: popular.popularToolIds,
    notYet: notYet.notYetEntries,
    categories: content.categories,
  });
  return {
    docs: context.docs,
    byId: new Map(context.docs.map((doc) => [doc.id, doc])),
    search: context.searcher,
    context,
    view: (query, expanded) => searchView(context, query, expanded),
  };
}

export function loadSearchEngine(): Promise<SearchEngine> {
  if (!pending) {
    pending = buildEngine().then(
      (engine) => {
        ready = engine;
        return engine;
      },
      (error: unknown) => {
        pending = null;
        throw error;
      },
    );
  }
  return pending;
}

export type SearchEngineState =
  | { status: 'idle' | 'loading'; engine: null }
  | { status: 'ready'; engine: SearchEngine }
  | { status: 'error'; engine: null };

/**
 * The search engine, loaded when `enabled` first becomes true.
 *
 * A failed load is not final: once `attempt` changes (the caller passes what
 * the visitor typed, say), the next render tries again. Without it a visitor
 * who reconnects would be told to try again with nothing left to try.
 */
export function useSearchEngine(enabled: boolean, attempt: unknown = null): SearchEngineState {
  const [state, setState] = useState<SearchEngineState & { attempt?: unknown }>(() =>
    ready ? { status: 'ready', engine: ready } : { status: 'idle', engine: null },
  );
  const settled =
    state.status === 'ready' || (state.status === 'error' && state.attempt === attempt);

  useEffect(() => {
    if (!enabled || settled) return;
    let alive = true;
    loadSearchEngine().then(
      (engine) => alive && setState({ status: 'ready', engine }),
      () => alive && setState({ status: 'error', engine: null, attempt }),
    );
    return () => {
      alive = false;
    };
  }, [enabled, settled, attempt]);

  if (enabled && !settled) return { status: 'loading', engine: null };
  if (state.status === 'ready') return { status: 'ready', engine: state.engine };
  return state.status === 'error'
    ? { status: 'error', engine: null }
    : { status: state.status, engine: null };
}
