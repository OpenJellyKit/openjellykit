import { parseJsonSource } from '@/engines/json-source';
import { ToolError } from '@/lib/errors';
import type { Options } from './options';
import { s } from './strings';

/** Deepest nesting accepted. JSON.stringify recurses, and Safari's stack is the smallest. */
export const MAX_DEPTH = 500;
/** Line numbers listed in a note before it is cut short. */
const LISTED = 10;

export type NdjsonResult = { output: string; summary: string; warnings: string[] };

type Line = { line: number; text: string };
type Bad = { line: number; column: number };

function nonBlankLines(input: string): Line[] {
  const out: Line[] = [];
  input
    .replace(/^﻿/, '')
    .split(/\r\n|\r|\n/)
    .forEach((text, index) => {
      if (text.trim() !== '') out.push({ line: index + 1, text: text.trim() });
    });
  return out;
}

function listLines(bad: readonly Bad[]): string {
  const shown = bad.slice(0, LISTED).map((b) => String(b.line));
  return bad.length > LISTED ? `${shown.join(', ')}, …` : shown.join(', ');
}

type Checked = {
  items: { text: string; value: unknown }[];
  bad: Bad[];
  unsafe: number;
  duplicates: number;
};

/** Parses every line on its own. Never throws for a bad line; it is reported in `bad`. */
function checkLines(lines: readonly Line[], keepValue: boolean): Checked {
  const checked: Checked = { items: [], bad: [], unsafe: 0, duplicates: 0 };
  for (const { line, text } of lines) {
    const parsed = parseJsonSource(text, { keepValue, maxWarnings: 0 });
    if (!parsed.ok) {
      checked.bad.push({ line, column: parsed.error.at.column });
      continue;
    }
    if (parsed.stats.maxDepth > MAX_DEPTH) throw new ToolError(s.tooDeepLine(line, MAX_DEPTH));
    checked.unsafe += parsed.warningCounts.unsafeInteger + parsed.warningCounts.numberOverflow;
    checked.duplicates += parsed.warningCounts.duplicateKey;
    checked.items.push({ text, value: parsed.value });
  }
  return checked;
}

function settleBad(checked: Checked, options: Options, warnings: string[]): void {
  const first = checked.bad[0];
  if (!first) return;
  if (options.invalid === 'stop') {
    throw new ToolError(s.badLine(first.line, first.column), {
      detail: checked.bad.length > 1 ? s.moreBad(checked.bad.length) : undefined,
    });
  }
  if (checked.items.length === 0) throw new ToolError(s.noValidLines);
  warnings.push(s.skipped(checked.bad.length, listLines(checked.bad)));
}

function ndjsonToArray(input: string, options: Options): NdjsonResult {
  const lines = nonBlankLines(input);
  if (lines.length === 0) throw new ToolError(s.noValues);
  const exact = options.layout === 'lines';
  const checked = checkLines(lines, !exact);
  const warnings: string[] = [];
  settleBad(checked, options, warnings);

  let output: string;
  if (exact) {
    output =
      checked.items.length === 0
        ? '[]\n'
        : `[\n${checked.items.map((item) => `  ${item.text}`).join(',\n')}\n]\n`;
  } else {
    const indent = options.layout === 'min' ? undefined : Number(options.layout);
    output = `${JSON.stringify(
      checked.items.map((item) => item.value),
      null,
      indent,
    )}\n`;
    if (checked.unsafe > 0) warnings.push(s.unsafe(checked.unsafe));
  }
  if (checked.duplicates > 0) warnings.push(s.duplicateKeys(checked.duplicates));
  return { output, summary: s.toArray(checked.items.length), warnings };
}

function arrayToNdjson(input: string, options: Options): NdjsonResult {
  const whole = parseJsonSource(input.replace(/^﻿/, ''), { maxWarnings: 0 });
  const warnings: string[] = [];
  if (whole.ok) {
    if (!Array.isArray(whole.value)) throw new ToolError(s.notArray);
    if (whole.stats.maxDepth > MAX_DEPTH + 1) throw new ToolError(s.tooDeep(MAX_DEPTH));
    const output = whole.value.map((item) => `${JSON.stringify(item)}\n`).join('');
    const unsafe = whole.warningCounts.unsafeInteger + whole.warningCounts.numberOverflow;
    if (unsafe > 0) warnings.push(s.unsafe(unsafe));
    if (whole.warningCounts.duplicateKey > 0) {
      warnings.push(s.duplicateKeys(whole.warningCounts.duplicateKey));
    }
    return { output, summary: s.toLines(whole.value.length), warnings };
  }

  // Not one JSON document: it may already be NDJSON, to be checked and compacted.
  const lines = nonBlankLines(input);
  if (lines.length === 0) throw new ToolError(s.noValues);
  const checked = checkLines(lines, true);
  if (checked.items.length === 0) {
    throw new ToolError(s.notJsonAt(whole.error.at.line, whole.error.at.column));
  }
  settleBad(checked, options, warnings);
  if (checked.unsafe > 0) warnings.push(s.unsafe(checked.unsafe));
  if (checked.duplicates > 0) warnings.push(s.duplicateKeys(checked.duplicates));
  const output = checked.items.map((item) => `${JSON.stringify(item.value)}\n`).join('');
  return { output, summary: s.revalidated(checked.items.length), warnings };
}

export function convertNdjson(input: string, options: Options): NdjsonResult {
  return options.to === 'json' ? ndjsonToArray(input, options) : arrayToNdjson(input, options);
}
