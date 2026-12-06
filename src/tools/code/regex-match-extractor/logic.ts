import { compilePattern, findMatches, flagsFor, groupCount, groupNames } from '@/engines/regex-run';
import { ToolError } from '@/lib/errors';
import type { Options } from './options';
import { s } from './strings';

export const MATCH_LIMIT = 100_000;

/** What each match contributes: a whole match or one group (a string), or every group (a row). */
type Taken = (string | undefined)[];

export type Prepared = {
  regex: RegExp;
  pick: (match: Taken, named: Record<string, string | undefined>) => Taken;
};

/** Compiles the pattern and checks the group choice against it. Throws for anything wrong. */
export function prepare(options: Options): Prepared {
  const regex = compilePattern(options.pattern, flagsFor(options));
  if (options.take === 'match') return { regex, pick: (all) => [all[0]] };

  const count = groupCount(regex);
  if (count === 0) throw new ToolError(s.noGroups, { detail: s.noGroupsDetail });
  if (options.take === 'groups') return { regex, pick: (all) => all.slice(1) };

  const spec = options.group.trim();
  if (spec === '') throw new ToolError(s.enterGroup);
  if (/^\d+$/.test(spec)) {
    const number = Number(spec);
    if (number < 1 || number > count) throw new ToolError(s.noSuchGroupNumber(number, count));
    return { regex, pick: (all) => [all[number]] };
  }
  if (!groupNames(regex).includes(spec)) throw new ToolError(s.noSuchGroupName(spec));
  return { regex, pick: (_all, named) => [named[spec]] };
}

function csvField(value: string | undefined): string {
  const text = value ?? '';
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

export function formatRows(
  rows: readonly Taken[],
  format: Options['format'],
  single: boolean,
): string {
  if (format === 'json') {
    const values = rows.map((row) =>
      single ? (row[0] ?? null) : row.map((value) => value ?? null),
    );
    return JSON.stringify(values, null, 2);
  }
  if (format === 'csv') return rows.map((row) => row.map(csvField).join(',')).join('\n');
  return rows.map((row) => row.map((value) => value ?? '').join('\t')).join('\n');
}

export type Extraction = { output: string; count: number; unique: number; truncated: boolean };

/** Every match, or the chosen groups of every match, as lines, CSV or JSON. */
export function extract(text: string, options: Options, limit = MATCH_LIMIT): Extraction {
  const { regex, pick } = prepare(options);
  const { matches, truncated } = findMatches(regex, text, limit);
  let rows = matches.map((match) => pick([match.text, ...match.groups], match.named));
  const count = rows.length;
  if (options.unique) {
    const seen = new Set<string>();
    rows = rows.filter((row) => {
      const key = JSON.stringify(row);
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }
  const output = count === 0 ? '' : formatRows(rows, options.format, options.take !== 'groups');
  return { output, count, unique: rows.length, truncated };
}
