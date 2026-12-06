/**
 * Search inside the tools that fit the files someone is holding.
 *
 * The same matcher as the site search (src/lib/search.ts), over a smaller
 * list: only tools the ranking found for these files. A tool is found by its
 * title, by the action it is listed under ("Compress", "Convert to PNG") and by
 * its keywords, when the search index has been loaded to supply them.
 */
import type { Ranked } from './file-rank';
import { createSearcher, type SearchDoc } from './search';

export type ScopedSearch = (query: string) => Ranked[];

export function createScopedSearch(
  entries: readonly Ranked[],
  /** Keywords per tool id, from the search index. Optional: search works without. */
  keywords: ReadonlyMap<string, readonly string[]> = new Map(),
  synonymGroups: readonly (readonly string[])[] = [],
): ScopedSearch {
  const byId = new Map<string, Ranked>();
  const docs: SearchDoc[] = [];
  for (const entry of entries) {
    if (byId.has(entry.tool.id)) continue;
    byId.set(entry.tool.id, entry);
    docs.push({
      id: entry.tool.id,
      title: entry.tool.title,
      description: entry.tool.action,
      keywords: [entry.tool.action.toLowerCase(), ...(keywords.get(entry.tool.id) ?? [])],
    });
  }
  const search = createSearcher(docs, synonymGroups);
  return (query) => {
    const found: Ranked[] = [];
    for (const hit of search(query, 50)) {
      const entry = byId.get(hit.doc.id);
      if (entry) found.push(entry);
    }
    return found;
  };
}
