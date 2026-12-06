import {
  HORIZONTAL_SPACE,
  isBlankLine,
  joinLines,
  splitLines,
  trimLine,
} from '@/engines/text-lines';
import type { Options } from './options';

export type CleanResult = {
  output: string;
  linesIn: number;
  linesOut: number;
  duplicatesRemoved: number;
  emptyRemoved: number;
};

/** Returns a whole number from 0 up to, but not including, `max`. */
export type RandomInt = (max: number) => number;

/**
 * C0 and C1 controls (but not the tab), DEL, soft hyphen, zero-width space, word joiner and
 * other invisible format characters, bidirectional controls and stray byte-order marks.
 * Zero-width joiner and non-joiner (U+200C, U+200D) and variation selectors are kept: emoji
 * sequences and several scripts are spelled with them.
 */
const INVISIBLE = /[\u0000-\u0008\u000B-\u001F\u007F-\u009F­؜᠎​‎‏‪-‮⁠-⁤⁦-⁯﻿￹-￻]/g;

const ANY_SPACE_RUN = new RegExp(`${HORIZONTAL_SPACE}+`, 'g');

const TEXT_ORDERS = new Set(['az', 'za', 'natural', 'natural-desc']);

/** A random whole number from the browser's cryptographic generator, without modulo bias. */
export function secureRandomInt(max: number): number {
  if (max <= 1) return 0;
  const limit = Math.floor(0x1_0000_0000 / max) * max;
  const buffer = new Uint32Array(1);
  for (;;) {
    globalThis.crypto.getRandomValues(buffer);
    const value = buffer[0] ?? 0;
    if (value < limit) return value % max;
  }
}

/** Fisher-Yates: every order is equally likely when `random` is uniform. Shuffles in place. */
export function shuffle<T>(items: T[], random: RandomInt = secureRandomInt): T[] {
  for (let index = items.length - 1; index > 0; index -= 1) {
    const other = random(index + 1);
    const held = items[index] as T;
    items[index] = items[other] as T;
    items[other] = held;
  }
  return items;
}

function comparisonKey(line: string, options: Options): string {
  let key = line.normalize('NFC');
  if (options.ignoreWhitespace) key = trimLine(key).replace(ANY_SPACE_RUN, ' ');
  // Upper then lower folds ß and SS together, which lower alone does not.
  if (options.ignoreCase) key = key.toUpperCase().toLowerCase();
  return key;
}

/** Code points rather than UTF-16 units, so an emoji counts once. */
function codePointLength(line: string): number {
  let count = 0;
  for (const _ of line) count += 1;
  return count;
}

function reorder(lines: string[], options: Options, random: RandomInt, locale?: string): string[] {
  switch (options.order) {
    case 'keep':
      return lines;
    case 'reverse':
      return lines.reverse();
    case 'shuffle':
      return shuffle(lines, random);
    case 'shortest':
    case 'longest': {
      const sign = options.order === 'shortest' ? 1 : -1;
      const keyed = lines.map((line) => ({ line, length: codePointLength(line) }));
      keyed.sort((a, b) => sign * (a.length - b.length));
      return keyed.map((entry) => entry.line);
    }
    default: {
      if (!TEXT_ORDERS.has(options.order)) return lines;
      const collator = new Intl.Collator(locale, {
        numeric: options.order === 'natural' || options.order === 'natural-desc',
        sensitivity: options.ignoreCase ? 'accent' : 'variant',
      });
      const sign = options.order === 'za' || options.order === 'natural-desc' ? -1 : 1;
      return lines.sort((a, b) => sign * collator.compare(a, b));
    }
  }
}

/**
 * Applies the chosen clean-ups in a fixed order: non-printing characters, trimming, spacing,
 * empty lines, duplicates, then the line order. Line endings and a final newline are kept.
 */
export function cleanText(
  text: string,
  options: Options,
  random: RandomInt = secureRandomInt,
  locale?: string,
): CleanResult {
  const split = splitLines(text);
  let lines = split.lines;
  const linesIn = lines.length;

  if (options.stripInvisible) lines = lines.map((line) => line.replace(INVISIBLE, ''));
  if (options.trimLines) lines = lines.map(trimLine);
  if (options.collapseSpaces) lines = lines.map((line) => line.replace(ANY_SPACE_RUN, ' '));

  let emptyRemoved = 0;
  if (options.removeEmpty) {
    const kept = lines.filter((line) => !isBlankLine(line));
    emptyRemoved = lines.length - kept.length;
    lines = kept;
  }

  let duplicatesRemoved = 0;
  if (options.dedupe) {
    const seen = new Set<string>();
    const kept: string[] = [];
    for (const line of lines) {
      const key = comparisonKey(line, options);
      if (seen.has(key)) continue;
      seen.add(key);
      kept.push(line);
    }
    duplicatesRemoved = lines.length - kept.length;
    lines = kept;
  }

  lines = reorder(lines, options, random, locale);

  return {
    output: joinLines(lines, split.eol, split.trailingNewline),
    linesIn,
    linesOut: lines.length,
    duplicatesRemoved,
    emptyRemoved,
  };
}
