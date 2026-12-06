/**
 * What a search shows, as data: the rows in order, before any words are put
 * on them. Pure, so the phrase table (e2e/search-phrases.json) can check it
 * without a browser. `use-tool-search` turns the rows into list items.
 */
import type { CategoryId } from '@/content/categories';
import type { NotYetEntry } from '@/content/not-yet';
import {
  createSearcher,
  normalise,
  singular,
  type KindLookup,
  type KindWords,
  type SearchAnswer,
  type SearchDoc,
  type Searcher,
} from '@/lib/search';

/**
 * Compact wire format of /search-index.json, written by src/site/search-index.ts.
 * Tool rows: id, title, description, keywords joined by "|", the kinds it takes
 * and makes (positions in `kinds`), the host id for a preset ('' otherwise),
 * and 1 when its job is converting one kind into another.
 */
export type SearchIndexFile = {
  v: 2;
  kinds: [id: string, family: string, extensions: string][];
  tools: [
    id: string,
    title: string,
    description: string,
    keywords: string,
    accepts: number[],
    produces: number[],
    host: string,
    converts: 0 | 1,
  ][];
};

/** Turns the wire format back into documents and the kind table. */
export function readSearchIndex(file: SearchIndexFile): { docs: SearchDoc[]; kinds: KindWords[] } {
  const kinds: KindWords[] = (file.kinds ?? []).map(([id, family, extensions]) => ({
    id,
    family,
    extensions: extensions ? extensions.split(' ') : [],
  }));
  const kindIds = (positions: readonly number[] | undefined) =>
    (positions ?? []).flatMap((position) => kinds[position]?.id ?? []);
  const docs: SearchDoc[] = file.tools.map(
    ([id, title, description, keywords, accepts, produces, host, converts]) => ({
      id,
      title,
      description,
      keywords: keywords ? keywords.split('|') : [],
      accepts: kindIds(accepts),
      produces: kindIds(produces),
      host: host || undefined,
      converts: converts === 1,
    }),
  );
  return { docs, kinds };
}

/** Everything a search needs, built once from the index file and the site's content. */
export function createSearchContext(
  file: SearchIndexFile,
  content: {
    synonymGroups: readonly (readonly string[])[];
    popularity: readonly string[];
    notYet: readonly NotYetEntry[];
    categories: readonly SearchCategory[];
  },
): SearchContext & { docs: SearchDoc[] } {
  const { docs, kinds } = readSearchIndex(file);
  const ids = new Set(docs.map((doc) => doc.id));
  return {
    docs,
    searcher: createSearcher(docs, content.synonymGroups, {
      popularity: content.popularity,
      kinds,
    }),
    categories: content.categories,
    notYet: content.notYet,
    has: (id) => ids.has(id),
  };
}

/** Where a "not here yet" row sends the person instead. */
export type Closest = { tool: string } | { category: CategoryId };

export type SearchRow =
  /** A tool. `closest` when it matched all but one word of the query. */
  | { type: 'tool'; id: string; closest: boolean }
  | { type: 'not-yet'; entry: NotYetEntry; closest: Closest }
  /** "All 43 tools in PDF & Documents". `pinned` when the query was the category's name. */
  | { type: 'category'; id: CategoryId; count: number; pinned: boolean }
  | { type: 'more'; count: number }
  | { type: 'browse' };

export type SearchView = {
  rows: SearchRow[];
  /** False when no tool matched every word of the query. */
  exact: boolean;
  /** How many words of the query had to match, after filler was dropped. */
  wordCount: number;
  /** Tool rows shown, and in all (before "Show N more"). */
  toolCount: number;
};

/** A category, reduced to what search needs. */
export type SearchCategory = { id: CategoryId; name: string; short: string };

export type SearchContext = {
  searcher: Searcher<SearchDoc>;
  categories: readonly SearchCategory[];
  notYet: readonly NotYetEntry[];
  /** Tool ids that exist, for checking a "not here yet" row's way out. */
  has: (id: string) => boolean;
};

/** Tool rows shown before "Show N more". */
export const FIRST_ROWS = 8;
/** Most tool rows a list ever holds, once expanded. */
export const MAX_ROWS = 60;

/** Words that say nothing about which tool is meant. */
const GENERIC = new Set([
  'image',
  'photo',
  'picture',
  'pic',
  'img',
  'file',
  'document',
  'online',
  'ai',
  'app',
  'convert',
  'converter',
  'change',
  'turn',
  'tool',
  'free',
  'my',
  'how',
]);

/** Words of a category name that do not name it ("&", "and"). */
const CATEGORY_NOISE = new Set(['and']);

function words(text: string): string[] {
  const clean = normalise(text);
  return clean ? clean.split(' ').map(singular) : [];
}

function overlaps(left: ReadonlySet<string> | undefined, right: ReadonlySet<string> | undefined) {
  if (!left || !right) return false;
  for (const value of left) if (right.has(value)) return true;
  return false;
}

/** The first "not here yet" entry the query asks for, if any. */
export function findNotYet(
  query: string,
  entries: readonly NotYetEntry[],
  answer: Pick<SearchAnswer, 'words' | 'conversion'>,
  kinds: KindLookup,
): NotYetEntry | undefined {
  const { conversion } = answer;
  const phrase = ` ${normalise(query)} `;
  const asked = answer.words.map(singular);
  const askedSet = new Set(asked);
  return entries.find((entry) => {
    if (conversion) {
      const from = kinds(conversion.from);
      const to = kinds(conversion.to);
      for (const [left, right] of entry.convert ?? []) {
        if (overlaps(kinds(left), from) && overlaps(kinds(right), to)) return true;
      }
    }
    if (entry.phrases?.some((text) => phrase.includes(` ${normalise(text)} `))) return true;
    const sets = (entry.words ?? []).map((set) => set.map(singular));
    const vocabulary = new Set(sets.flat());
    const onlyKnown = asked.every((word) => vocabulary.has(word) || GENERIC.has(word));
    return onlyKnown && sets.some((set) => set.every((word) => askedSet.has(word)));
  });
}

/** The category the whole query names: "pdf", "images", "developer tools". */
export function namedCategory(
  query: string,
  categories: readonly SearchCategory[],
): SearchCategory | undefined {
  const asked = words(query).filter((word) => word !== 'tool');
  if (asked.length === 0) return undefined;
  const key = asked.join(' ');
  return categories.find((category) => {
    if (category.id === key || words(category.short).join(' ') === key) return true;
    const name = words(category.name).filter((word) => !CATEGORY_NOISE.has(word));
    return name.join(' ') === key || (asked.length === 1 && name.includes(key));
  });
}

function categoryOf(id: string): CategoryId {
  return id.split('/')[0] as CategoryId;
}

/**
 * The rows for `query`, in order:
 *   a "not here yet" row when the query asks for something the site lacks,
 *   the category the query names, pinned,
 *   the tools (the first eight, then "Show N more" unless `expanded`),
 *   categories whose names contain the query.
 * When no tool matches every word: the closest matches, the category they
 * point at and "Browse all categories", so a search never ends empty.
 */
export function searchView(context: SearchContext, query: string, expanded: boolean): SearchView {
  const { searcher, categories, notYet, has } = context;
  const answer = searcher.answer(query);
  const counts = new Map<CategoryId, number>();
  for (const id of searcher.ids) counts.set(categoryOf(id), (counts.get(categoryOf(id)) ?? 0) + 1);
  const categoryRow = (id: CategoryId, pinned: boolean): SearchRow => ({
    type: 'category',
    id,
    count: counts.get(id) ?? 0,
    pinned,
  });

  const rows: SearchRow[] = [];
  const missing = findNotYet(query, notYet, answer, searcher.kinds);
  if (missing) {
    const target = missing.closest;
    const closest: Closest | null = target.includes('/')
      ? has(target)
        ? { tool: target }
        : null
      : categories.some((category) => category.id === target)
        ? { category: target as CategoryId }
        : null;
    if (closest) rows.push({ type: 'not-yet', entry: missing, closest });
  }

  const named = namedCategory(query, categories);
  const ids = answer.hits.map((hit) => hit.doc.id);
  const shown = ids.slice(0, expanded ? MAX_ROWS : FIRST_ROWS);

  if (answer.exact && ids.length > 0) {
    if (named) rows.push(categoryRow(named.id, true));
    for (const id of shown) rows.push({ type: 'tool', id, closest: false });
    const more = Math.min(ids.length, MAX_ROWS) - shown.length;
    if (more > 0) rows.push({ type: 'more', count: more });
    const needle = normalise(query);
    const mentioned = categories.filter(
      (category) =>
        category.id !== named?.id &&
        needle.length >= 2 &&
        (normalise(category.name).includes(needle) || category.id === needle),
    );
    for (const category of mentioned.slice(0, 2)) rows.push(categoryRow(category.id, false));
    return { rows, exact: true, wordCount: answer.words.length, toolCount: shown.length };
  }

  if (ids.length === 0 && named) {
    // "developer tools": no tool says it, but the category is the answer.
    rows.push(categoryRow(named.id, true));
    return { rows, exact: true, wordCount: answer.words.length, toolCount: 0 };
  }
  for (const id of shown) rows.push({ type: 'tool', id, closest: true });
  const more = Math.min(ids.length, MAX_ROWS) - shown.length;
  if (more > 0) rows.push({ type: 'more', count: more });
  const pointed = named?.id ?? (ids[0] ? categoryOf(ids[0]) : undefined);
  if (pointed) rows.push(categoryRow(pointed, false));
  rows.push({ type: 'browse' });
  return { rows, exact: false, wordCount: answer.words.length, toolCount: shown.length };
}
