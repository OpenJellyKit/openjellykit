import { parseJsonSource } from '@/engines/json-source';
import { ToolError } from '@/lib/errors';
import type { Readout, ReadoutSection } from '@/lib/readout';
import type { Options } from './options';
import { s } from './strings';

export type { Options };

/** Rows shown in the table of matches. The result section may hold more. */
export const TABLE_ROWS = 500;
/** Characters of one value shown in the table. */
export const PREVIEW_CHARS = 160;
/** Characters of the copyable result, so a huge match cannot freeze the page. */
export const RESULT_CHARS = 2_000_000;

export type Match = {
  /** Normalized path (RFC 9535), e.g. `$['store']['book'][0]`. */
  path: string;
  /** JSON Pointer (RFC 6901), e.g. `/store/book/0`. */
  pointer: string;
  value: unknown;
};

function columnAt(text: string, index: number): number {
  return Array.from(text.slice(0, index)).length + 1;
}

function nextSolid(text: string, from: number): string {
  for (let i = from; i < text.length; i++) {
    const c = text[i]!;
    if (c !== ' ' && c !== '\t') return c;
  }
  return '';
}

/**
 * Checks the shape of a path before it is run, because the library quietly
 * accepts much that is malformed (`$[` selects the root) and would try to run
 * filters as code. Returns the trimmed path.
 */
export function checkPath(input: string): string {
  const path = input.trim();
  if (!path) throw new ToolError(s.enterPath);
  if (!path.startsWith('$')) {
    const suggestion = path.startsWith('.') || path.startsWith('[') ? `$${path}` : `$.${path}`;
    throw new ToolError(s.mustStartWithDollar, {
      detail: s.mustStartWithDollarDetail(suggestion),
    });
  }
  let depth = 0;
  let openedAt = 0;
  let quote = '';
  let quoteAt = 0;
  for (let i = 0; i < path.length; i++) {
    const c = path[i]!;
    if (quote) {
      if (c === '\\') i++;
      else if (c === quote) quote = '';
      continue;
    }
    if (depth > 0 && (c === "'" || c === '"')) {
      quote = c;
      quoteAt = i;
    } else if (c === '[') {
      if (depth === 0) openedAt = i;
      depth++;
      const next = nextSolid(path, i + 1);
      if (next === '?') throw new ToolError(s.filtersOff, { detail: s.filtersOffDetail });
      if (next === '(') throw new ToolError(s.scriptOff, { detail: s.scriptOffDetail });
      if (next === ']') throw new ToolError(s.emptyBrackets(columnAt(path, i)));
    } else if (c === ']') {
      depth--;
      if (depth < 0) throw new ToolError(s.unexpectedClose(c, columnAt(path, i)));
    }
  }
  if (quote) throw new ToolError(s.unclosedQuote(columnAt(path, quoteAt)));
  if (depth > 0) throw new ToolError(s.unclosedBracket(columnAt(path, openedAt)));
  if (path.endsWith('.')) throw new ToolError(s.trailingDot, { detail: s.trailingDotDetail });
  return path;
}

function pointerSegments(pointer: string): string[] {
  if (pointer === '') return [];
  return pointer
    .split('/')
    .slice(1)
    .map((part) => part.replaceAll('~1', '/').replaceAll('~0', '~'));
}

/** A member name as RFC 9535 writes it in a normalized path. */
export function quoteName(name: string): string {
  let out = "'";
  for (const c of name) {
    const code = c.codePointAt(0)!;
    if (c === "'") out += "\\'";
    else if (c === '\\') out += '\\\\';
    else if (c === '\b') out += '\\b';
    else if (c === '\f') out += '\\f';
    else if (c === '\n') out += '\\n';
    else if (c === '\r') out += '\\r';
    else if (c === '\t') out += '\\t';
    else if (code < 0x20) out += `\\u${code.toString(16).padStart(4, '0')}`;
    else out += c;
  }
  return `${out}'`;
}

const INDEX = /^(0|[1-9]\d*)$/;

function own(container: unknown, key: string): unknown {
  if (container !== null && typeof container === 'object' && Object.hasOwn(container, key)) {
    return (container as Record<string, unknown>)[key];
  }
  return undefined;
}

/**
 * Rebuilds a match's normalized path from its JSON Pointer, walking the
 * document so an array index and an object key that looks like a number are
 * told apart. Also says whether the path read `length` off an array.
 */
export function describeLocation(
  root: unknown,
  pointer: string,
): { path: string; arrayLength: boolean } {
  let path = '$';
  let current: unknown = root;
  let arrayLength = false;
  for (const segment of pointerSegments(pointer)) {
    if (Array.isArray(current) && INDEX.test(segment)) {
      path += `[${segment}]`;
    } else {
      // A string has no members in JSON; whatever the engine read off one is not in the document.
      if (typeof current === 'string' || (Array.isArray(current) && segment === 'length')) {
        arrayLength = true;
      }
      path += `[${quoteName(segment)}]`;
    }
    current = own(current, segment);
  }
  return { path, arrayLength };
}

type Frame =
  | { kind: 'array'; items: unknown[]; i: number; depth: number }
  | { kind: 'object'; target: Record<string, unknown>; keys: string[]; i: number; depth: number };

/**
 * JSON text for a value, stopping once it passes `limit` characters. Iterative,
 * so a deeply nested match cannot overflow the stack, and bounded, so a match
 * the size of the whole document costs no more than the limit.
 */
export function writeJson(
  value: unknown,
  indent: string,
  limit: number,
): { text: string; complete: boolean } {
  let out = '';
  const stack: Frame[] = [];
  const newline = (depth: number) => (indent ? `\n${indent.repeat(depth)}` : '');
  const colon = indent ? ': ' : ':';
  const open = (item: unknown, depth: number) => {
    if (Array.isArray(item)) {
      if (item.length === 0) out += '[]';
      else {
        out += '[';
        stack.push({ kind: 'array', items: item, i: 0, depth });
      }
    } else if (item !== null && typeof item === 'object') {
      const target = item as Record<string, unknown>;
      const keys = Object.keys(target);
      if (keys.length === 0) out += '{}';
      else {
        out += '{';
        stack.push({ kind: 'object', target, keys, i: 0, depth });
      }
    } else {
      out += JSON.stringify(item) ?? 'null';
    }
  };
  open(value, 0);
  while (stack.length > 0 && out.length <= limit) {
    const top = stack[stack.length - 1]!;
    const size = top.kind === 'array' ? top.items.length : top.keys.length;
    if (top.i >= size) {
      stack.pop();
      out += newline(top.depth) + (top.kind === 'array' ? ']' : '}');
      continue;
    }
    out += (top.i > 0 ? ',' : '') + newline(top.depth + 1);
    if (top.kind === 'array') {
      const item = top.items[top.i];
      top.i++;
      open(item, top.depth + 1);
    } else {
      const key = top.keys[top.i]!;
      top.i++;
      out += JSON.stringify(key) + colon;
      open(top.target[key], top.depth + 1);
    }
  }
  return { text: out, complete: stack.length === 0 && out.length <= limit };
}

/** One line of a value for the table: compact, cut short with an ellipsis. */
export function previewValue(value: unknown, limit = PREVIEW_CHARS): string {
  const { text, complete } = writeJson(value, '', limit);
  return complete ? text : `${text.slice(0, limit)}…`;
}

type RawResult = { path: string; pointer: string; value: unknown };

/** Runs a checked path over a parsed document. Script evaluation is always off. */
export async function selectMatches(
  root: unknown,
  path: string,
): Promise<{ matches: Match[]; arrayLength: boolean }> {
  // The library returns nothing at all for a falsy root; only `$` can match one.
  if (root === null || root === false || root === 0 || root === '') {
    return {
      matches: path === '$' ? [{ path: '$', pointer: '', value: root }] : [],
      arrayLength: false,
    };
  }
  const { JSONPath } = await import('jsonpath-plus');
  let raw: RawResult[];
  try {
    raw =
      (JSONPath({ path, json: root as object, eval: false, wrap: true, resultType: 'all' }) as
        RawResult[] | undefined) ?? [];
  } catch (error) {
    if (error instanceof RangeError) throw new ToolError(s.tooDeep);
    const message = error instanceof Error ? error.message : '';
    if (message.includes('Eval [?(')) throw new ToolError(s.filtersOff);
    if (message.includes('Eval [(')) throw new ToolError(s.scriptOff);
    // The document is already valid JSON, so anything else the library throws is about the path.
    throw new ToolError(s.unreadablePath, { cause: error });
  }
  let arrayLength = false;
  const matches = raw.map((result) => {
    const location = describeLocation(root, result.pointer);
    if (location.arrayLength) arrayLength = true;
    return { path: location.path, pointer: result.pointer, value: result.value };
  });
  return { matches, arrayLength };
}

function resultText(
  matches: readonly Match[],
  copyAs: Options['copyAs'],
): { text: string; shown: number } {
  if (copyAs !== 'values') {
    let text = '';
    let shown = 0;
    for (const match of matches) {
      const line = copyAs === 'paths' ? match.path : match.pointer;
      if (text.length + line.length + 1 > RESULT_CHARS) break;
      text += (shown > 0 ? '\n' : '') + line;
      shown++;
    }
    return { text, shown };
  }
  const parts: string[] = [];
  let used = 2;
  for (const match of matches) {
    const { text, complete } = writeJson(match.value, '  ', RESULT_CHARS - used);
    if (!complete || used + text.length > RESULT_CHARS) break;
    parts.push(`  ${text.replaceAll('\n', '\n  ')}`);
    used += text.length + 4;
  }
  return { text: parts.length > 0 ? `[\n${parts.join(',\n')}\n]` : '[]', shown: parts.length };
}

/** Parses the document, runs the path and describes what it selected. */
export async function runQuery(text: string, options: Options): Promise<Readout> {
  const path = checkPath(options.path);
  if (!text.trim()) throw new ToolError(s.emptyDocument);
  const parsed = parseJsonSource(text);
  if (!parsed.ok) {
    const { at, found } = parsed.error;
    throw new ToolError(s.invalidJson(at.line, at.column, found));
  }
  const { matches, arrayLength } = await selectMatches(parsed.value, path);

  const notes: ReadoutSection[] = [];
  if (parsed.warningCounts.unsafeInteger > 0) {
    notes.push({
      kind: 'note',
      tone: 'warn',
      text: s.unsafeIntegers(parsed.warningCounts.unsafeInteger),
    });
  }
  if (parsed.warningCounts.duplicateKey > 0) {
    notes.push({
      kind: 'note',
      tone: 'warn',
      text: s.duplicateKeys(parsed.warningCounts.duplicateKey),
    });
  }
  if (arrayLength) notes.push({ kind: 'note', tone: 'info', text: s.lengthNote });

  if (matches.length === 0) {
    return { summary: { tone: 'warn', text: s.noMatches }, sections: notes };
  }

  const result = resultText(matches, options.copyAs);
  if (result.shown < matches.length) {
    notes.push({
      kind: 'note',
      tone: 'info',
      text: s.resultTruncated(result.shown, matches.length),
    });
  }
  const rows = matches
    .slice(0, TABLE_ROWS)
    .map((match, index) => [String(index + 1), match.path, previewValue(match.value)]);
  return {
    summary: { tone: 'ok', text: s.matchCount(matches.length) },
    sections: [
      ...notes,
      {
        kind: 'table',
        title: matches.length > TABLE_ROWS ? s.firstMatches(TABLE_ROWS) : s.matchesTable,
        columns: [s.number, s.location, s.value],
        rows,
        numeric: [0],
      },
      { kind: 'code', title: s.result, text: result.text },
    ],
  };
}
