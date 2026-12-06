import { ToolError } from '@/lib/errors';
import { s } from './strings';

/**
 * Running JavaScript regular expressions over text: compiling a pattern someone typed, walking
 * every match and splitting on matches. Callers that run a pattern they did not write should do so
 * in a worker with a time limit, since any of these can take exponential time on a hostile pattern.
 */

export type RegexFlags = {
  ignoreCase?: boolean;
  multiline?: boolean;
  dotAll?: boolean;
  unicode?: boolean;
};

/** The flag letters for the options, always including g. */
export function flagsFor(options: RegexFlags): string {
  return [
    'g',
    options.ignoreCase ? 'i' : '',
    options.multiline ? 'm' : '',
    options.dotAll ? 's' : '',
    options.unicode ? 'u' : '',
  ].join('');
}

/** Compiles a pattern, turning a syntax error into a ToolError that keeps the engine's reason. */
export function compilePattern(source: string, flags: string): RegExp {
  if (source === '') throw new ToolError(s.emptyPattern);
  try {
    return new RegExp(source, flags);
  } catch (cause) {
    const message = cause instanceof Error ? cause.message : String(cause);
    throw new ToolError(s.invalidPattern, {
      // Engines prefix the reason with the whole pattern; keep only the reason.
      detail: message.replace(/^Invalid regular expression: \/[\s\S]*\/[a-z]*: /, ''),
      cause,
    });
  }
}

/** How many capturing groups the pattern has. */
export function groupCount(regex: RegExp): number {
  // An empty alternative always matches, and the result has one slot per group.
  return (
    (new RegExp(`${regex.source}|`, regex.flags.replace(/[gy]/g, '')).exec('')?.length ?? 1) - 1
  );
}

/** Names of the named groups, in the order they appear. */
export function groupNames(regex: RegExp): string[] {
  const groups = new RegExp(`${regex.source}|`, regex.flags.replace(/[gy]/g, '')).exec('')?.groups;
  return groups ? Object.keys(groups) : [];
}

export type Match = {
  /** Offset in UTF-16 code units. */
  index: number;
  text: string;
  /** Numbered groups from 1; undefined where a group did not take part. */
  groups: (string | undefined)[];
  /** Named groups; a null-prototype record, so a group called __proto__ is safe. */
  named: Record<string, string | undefined>;
};

export type MatchList = { matches: Match[]; truncated: boolean };

function withGlobal(regex: RegExp): RegExp {
  return new RegExp(regex.source, regex.flags.includes('g') ? regex.flags : `${regex.flags}g`);
}

/** Where to look next after an empty match, stepping over a whole surrogate pair in u mode. */
function stepPast(regex: RegExp, text: string, index: number): number {
  const code = text.codePointAt(index) ?? 0;
  return index + (regex.unicode && code > 0xffff ? 2 : 1);
}

/** Every match, left to right, as String.prototype.matchAll finds them. */
export function findMatches(regex: RegExp, text: string, limit = Infinity): MatchList {
  const re = withGlobal(regex);
  const matches: Match[] = [];
  for (;;) {
    const found = re.exec(text);
    if (!found) return { matches, truncated: false };
    if (matches.length >= limit) return { matches, truncated: true };
    const named: Record<string, string | undefined> = Object.create(null) as Record<
      string,
      string | undefined
    >;
    if (found.groups) {
      for (const [name, value] of Object.entries(found.groups)) named[name] = value;
    }
    matches.push({ index: found.index, text: found[0], groups: found.slice(1), named });
    if (found[0] === '') {
      re.lastIndex = stepPast(re, text, re.lastIndex);
      if (re.lastIndex > text.length) return { matches, truncated: false };
    }
  }
}

export type SplitResult = {
  /** The text between delimiters: always one more than `delimiters`. */
  pieces: string[];
  delimiters: string[];
};

/**
 * Splits text where the pattern matches, with the semantics of String.prototype.split for a
 * regular expression (an empty match at the start, at the end or right after another match does
 * not split), except that capture groups are not spliced into the result: the whole delimiter is
 * returned separately instead.
 */
export function splitByPattern(regex: RegExp, text: string): SplitResult {
  const re = withGlobal(regex);
  const pieces: string[] = [];
  const delimiters: string[] = [];
  if (text === '') return { pieces: [''], delimiters };
  let pieceStart = 0;
  re.lastIndex = 0;
  for (;;) {
    const found = re.exec(text);
    if (!found || found.index >= text.length) break;
    const end = found.index + found[0].length;
    if (end === pieceStart) {
      re.lastIndex = stepPast(re, text, found.index);
      if (re.lastIndex > text.length) break;
      continue;
    }
    pieces.push(text.slice(pieceStart, found.index));
    delimiters.push(found[0]);
    pieceStart = end;
    re.lastIndex = found[0] === '' ? stepPast(re, text, end) : end;
    if (re.lastIndex > text.length) break;
  }
  pieces.push(text.slice(pieceStart));
  return { pieces, delimiters };
}
