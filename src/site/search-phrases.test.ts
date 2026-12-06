/**
 * The phrase table (e2e/search-phrases.json) against the real index: every
 * phrase must put its tools among the first five tool results, and show its
 * "not here yet" row first. This is how search is tuned; queries are never
 * collected.
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { categories } from '@/content/categories';
import { notYetEntries } from '@/content/not-yet';
import { popularToolIds } from '@/content/popular';
import { synonymGroups } from '@/content/synonyms';
import { createSearchContext, searchView, type SearchRow } from './search-answer';
import { buildSearchIndex } from './search-index';

type Phrase = { q: string; top5?: string[]; notYet?: string };

const table = JSON.parse(
  readFileSync(path.join(process.cwd(), 'e2e', 'search-phrases.json'), 'utf8'),
) as { phrases: Phrase[] };

const context = createSearchContext(buildSearchIndex(), {
  synonymGroups,
  popularity: popularToolIds,
  notYet: notYetEntries,
  categories,
});

function toolIds(rows: readonly SearchRow[]): string[] {
  return rows.flatMap((row) => (row.type === 'tool' ? [row.id] : []));
}

describe('the phrase table', () => {
  it('has at least a hundred distinct phrases, each with something to check', () => {
    const queries = table.phrases.map((phrase) => phrase.q.trim().toLowerCase());
    expect(queries.length).toBeGreaterThanOrEqual(100);
    expect(new Set(queries).size).toBe(queries.length);
    for (const phrase of table.phrases) {
      expect(Boolean(phrase.top5?.length) || Boolean(phrase.notYet), phrase.q).toBe(true);
    }
  });

  it('names only tools and entries that exist', () => {
    const keys = new Set(notYetEntries.map((entry) => entry.key));
    for (const phrase of table.phrases) {
      for (const id of phrase.top5 ?? []) expect(context.has(id), `${phrase.q}: ${id}`).toBe(true);
      if (phrase.notYet) expect(keys.has(phrase.notYet), phrase.q).toBe(true);
    }
  });

  it.each(table.phrases)('$q', ({ q, top5, notYet }) => {
    const view = searchView(context, q, false);
    const firstFive = toolIds(view.rows).slice(0, 5);
    for (const id of top5 ?? []) expect(firstFive, `${q} should list ${id}`).toContain(id);
    if (notYet) {
      const first = view.rows[0];
      expect(first?.type === 'not-yet' ? first.entry.key : first?.type, q).toBe(notYet);
    }
  });
});
