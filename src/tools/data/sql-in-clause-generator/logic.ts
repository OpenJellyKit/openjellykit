import { inferColumn, literal, quoteText } from '@/engines/sql-emit';
import { ToolError } from '@/lib/errors';
import { code } from '@/lib/strings';
import type { InClauseOptions } from './options';
import { s } from './strings';

export type { InClauseOptions };

export type InClauseResult = { output: string; summary: string; values: number };

const SEPARATORS: Record<Exclude<InClauseOptions['split'], 'auto'>, RegExp> = {
  lines: /\r\n|\r|\n/,
  commas: /\r\n|\r|\n|,/,
  whitespace: /[\s,]+/,
};

/** Splits the pasted text into trimmed, non-blank values. */
export function splitValues(
  text: string,
  split: InClauseOptions['split'],
  unwrap: boolean,
): string[] {
  const mode = split === 'auto' ? (/[\r\n]/.test(text.trim()) ? 'lines' : 'commas') : split;
  return text
    .split(SEPARATORS[mode])
    .map((part) => {
      const value = part.trim();
      if (!unwrap || value.length < 2) return value;
      const mark = value[0];
      if ((mark === "'" || mark === '"') && value.endsWith(mark)) {
        return value.slice(1, -1).replaceAll(mark + mark, mark);
      }
      return value;
    })
    .filter((value) => value !== '');
}

const collator = new Intl.Collator('en', { numeric: true });

const INTEGER = /^[+-]?\d+$/;

/** Numeric order; whole numbers too long for a float (long ids) are ordered exactly. */
function compareNumbers(a: string, b: string): number {
  const x = Number(a);
  const y = Number(b);
  if (x !== y) return x < y ? -1 : 1;
  if (!INTEGER.test(a) || !INTEGER.test(b)) return 0;
  const exactA = BigInt(a);
  const exactB = BigInt(b);
  return exactA === exactB ? 0 : exactA < exactB ? -1 : 1;
}

export function buildInClause(text: string, options: InClauseOptions): InClauseResult {
  const values = splitValues(text, options.split, options.unwrap);
  if (values.length === 0) throw new ToolError(s.noValues);

  const kind = options.quote === 'auto' ? inferColumn(values).kind : 'text';
  const numeric = kind === 'integer' || kind === 'bigint' || kind === 'decimal';
  let items = values.map((value) => ({
    value,
    sql: numeric ? literal(value, kind, options.dialect) : quoteText(value, options.dialect),
  }));

  let duplicates = 0;
  if (options.dedupe) {
    const seen = new Set<string>();
    items = items.filter((item) => {
      if (seen.has(item.sql)) {
        duplicates += 1;
        return false;
      }
      seen.add(item.sql);
      return true;
    });
  }
  if (options.sort) {
    items.sort((a, b) =>
      numeric ? compareNumbers(a.value, b.value) : collator.compare(a.value, b.value),
    );
  }

  const size = options.chunk > 0 ? Math.floor(options.chunk) : items.length;
  const lists: string[] = [];
  for (let start = 0; start < items.length; start += size) {
    const chunk = items.slice(start, start + size).map((item) => item.sql);
    const body = options.perLine ? `\n  ${chunk.join(',\n  ')}\n` : chunk.join(', ');
    lists.push(code`IN (${body})`);
  }

  const column = options.column.trim();
  let output: string;
  if (!column) output = lists.join('\n\n');
  else {
    const tests = lists.map((list) => `${column} ${list}`);
    output = tests.length === 1 ? (tests[0] ?? '') : `(${tests.join(code`\n  OR `)})`;
  }

  const notes = [s.summary(items.length)];
  if (duplicates > 0) notes.push(s.duplicates(duplicates));
  if (lists.length > 1) notes.push(s.chunks(lists.length));
  return { output, summary: notes.join(' '), values: items.length };
}
