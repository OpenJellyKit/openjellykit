import { ToolError } from '@/lib/errors';
import type { Readout, ReadoutSegment } from '@/lib/readout';
import { s } from './strings';

export type RegexOptions = {
  pattern: string;
  global: boolean;
  ignoreCase: boolean;
  multiline: boolean;
  dotAll: boolean;
  unicode: boolean;
};

export type RegexMatch = {
  /** Offset of the match in UTF-16 code units. */
  index: number;
  text: string;
  /** Numbered groups, starting with group 1. Undefined means it did not participate. */
  groups: (string | undefined)[];
  named: Record<string, string | undefined>;
};

export type RegexResult = { flags: string; matches: RegexMatch[]; truncated: boolean };

export const MATCH_LIMIT = 1000;

export function buildFlags(options: RegexOptions): string {
  return [
    options.global ? 'g' : '',
    options.ignoreCase ? 'i' : '',
    options.multiline ? 'm' : '',
    options.dotAll ? 's' : '',
    options.unicode ? 'u' : '',
  ].join('');
}

/** Compiles the pattern, turning a syntax error into a readable ToolError. */
export function compileRegex(options: RegexOptions): RegExp {
  if (!options.pattern) throw new ToolError(s.enterAPatternToTest);
  try {
    return new RegExp(options.pattern, buildFlags(options));
  } catch (cause) {
    const message = cause instanceof Error ? cause.message : String(cause);
    throw new ToolError(s.thatPatternIsNot, {
      // Engines prefix the message with the whole pattern; keep just the reason.
      detail: message.replace(/^Invalid regular expression: \/[\s\S]*\/[a-z]*: /, ''),
      cause,
    });
  }
}

/** Finds matches. Without the global flag, at most one is returned. */
export function runRegex(text: string, options: RegexOptions, limit = MATCH_LIMIT): RegexResult {
  const regex = compileRegex(options);
  const matches: RegexMatch[] = [];
  let truncated = false;

  const record = (match: RegExpExecArray) => {
    matches.push({
      index: match.index,
      text: match[0],
      groups: match.slice(1),
      named: match.groups ? { ...match.groups } : {},
    });
  };

  if (!regex.global) {
    const match = regex.exec(text);
    if (match) record(match);
    return { flags: regex.flags, matches, truncated };
  }

  for (;;) {
    const match = regex.exec(text);
    if (!match) break;
    if (matches.length >= limit) {
      truncated = true;
      break;
    }
    record(match);
    // An empty match would otherwise be found again at the same position forever.
    if (match[0] === '') {
      const code = text.codePointAt(regex.lastIndex) ?? 0;
      regex.lastIndex += regex.unicode && code > 0xffff ? 2 : 1;
      if (regex.lastIndex > text.length) break;
    }
  }
  return { flags: regex.flags, matches, truncated };
}

/** Splits the text into plain and highlighted runs. */
export function highlight(text: string, matches: readonly RegexMatch[]): ReadoutSegment[] {
  const segments: ReadoutSegment[] = [];
  let cursor = 0;
  for (const match of matches) {
    if (match.text === '') continue;
    if (match.index > cursor) segments.push({ text: text.slice(cursor, match.index) });
    segments.push({ text: match.text, tone: 'hit' });
    cursor = match.index + match.text.length;
  }
  if (cursor < text.length) segments.push({ text: text.slice(cursor) });
  return segments;
}

function show(value: string | undefined): string {
  if (value === undefined) return '(not matched)';
  return value === '' ? '(empty)' : value;
}

export function describeGroups(match: RegexMatch): string {
  const namedValues = new Map(Object.entries(match.named));
  const parts = match.groups.map((value, index) => `${index + 1}: ${show(value)}`);
  for (const [name, value] of namedValues) parts.push(`${name}: ${show(value)}`);
  return parts.join('  ·  ');
}

export function regexReadout(text: string, result: RegexResult): Readout {
  const count = result.matches.length;
  if (count === 0) {
    return {
      summary: { tone: 'warn', text: s.noMatches },
      sections: [{ kind: 'segments', title: s.text, segments: [{ text }] }],
    };
  }
  const hasGroups = result.matches.some((match) => match.groups.length > 0);
  const tableRows = result.matches
    .slice(0, 200)
    .map((match, index) => [
      String(index + 1),
      `${match.index}–${match.index + match.text.length}`,
      show(match.text),
      ...(hasGroups ? [describeGroups(match)] : []),
    ]);
  return {
    summary: {
      tone: 'ok',
      text: result.truncated
        ? s.moreThanMatchesShowingThe(count)
        : s.withFlags(count, count === 1 ? s.match : s.matches2, result.flags),
    },
    sections: [
      { kind: 'segments', title: s.matchesInContext, segments: highlight(text, result.matches) },
      {
        kind: 'table',
        title: count > 200 ? s.first200Matches : s.matches,
        columns: ['#', s.position, s.match2, ...(hasGroups ? [s.groups] : [])],
        rows: tableRows,
        numeric: [0],
      },
    ],
  };
}
