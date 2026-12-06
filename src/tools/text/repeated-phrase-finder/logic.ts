import { repeatedPhrases, wordTokens } from '@/engines/text-stats';
import { formatNumber } from '@/lib/format';
import type { Readout, ReadoutSection } from '@/lib/readout';
import type { Options } from './options';
import { s } from './strings';

export const TABLE_ROWS = 300;

/** A value typed outside the field's range is brought back inside it. */
function within(value: number, min: number, max: number, fallback: number): number {
  if (!Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, Math.floor(value)));
}

export function findPhrases(text: string, options: Options): Readout {
  const tokens = wordTokens(text);
  if (tokens.length === 0) {
    return { summary: { tone: 'neutral', text: s.noWords }, sections: [] };
  }
  const minWords = within(options.minWords, 2, 6, 3);
  const maxWords = Math.max(minWords, within(options.maxWords, 2, 6, 6));
  const found = repeatedPhrases(text, tokens, {
    minWords,
    maxWords,
    minCount: within(options.minCount, 2, 100, 2),
    includeCommon: options.includeCommon,
  });

  const sections: ReadoutSection[] = [];
  if (found.length > 0) {
    sections.push({
      kind: 'table',
      columns: [s.phrase, s.words, s.times],
      rows: found
        .slice(0, TABLE_ROWS)
        .map((entry) => [entry.phrase, formatNumber(entry.words, 0), formatNumber(entry.count, 0)]),
      numeric: [1, 2],
    });
    if (found.length > TABLE_ROWS) {
      sections.push({ kind: 'note', tone: 'info', text: s.shownFirst(TABLE_ROWS, found.length) });
    }
  }
  sections.push({ kind: 'note', tone: 'info', text: s.howCounted });
  if (!options.includeCommon) sections.push({ kind: 'note', tone: 'info', text: s.commonHidden });

  return {
    summary: found.length
      ? { tone: 'info', text: s.found(found.length) }
      : { tone: 'ok', text: s.none },
    sections,
  };
}
