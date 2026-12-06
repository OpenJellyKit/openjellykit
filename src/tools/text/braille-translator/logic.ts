import type { Tone } from '@/lib/readout';
import {
  ALIASES,
  BLANK,
  CAPITAL,
  CAPITAL_WORD,
  CLOSE_QUOTE,
  COMMA,
  GRADE_1,
  LETTERS,
  NUMBER_SIGN,
  OPEN_QUOTE,
  PERIOD,
  SYMBOLS,
} from './cells';
import type { Options } from './options';
import { s } from './strings';

export type Translation = { output: string; notice?: { tone: Tone; text: string } };

const UNKNOWN = '�';
const LIST_MAX = 20;
const WHITESPACE = /\s/u;
const A = 97;

function isLatinLetter(char: string): boolean {
  return char.length === 1 && /[A-Za-z]/.test(char);
}

/** A letter with accents becomes its plain letter; anything else is returned as it is. */
function baseLetter(char: string): string {
  if (char.length === 1 && char.charCodeAt(0) < 0x80) return char;
  const base = char.normalize('NFD').replace(/\p{M}/gu, '');
  return isLatinLetter(base) ? base : char;
}

/** True where a quotation mark opens: at the start of a word or after an opening bracket. */
function opensAt(previous: string | undefined): boolean {
  return previous === undefined || WHITESPACE.test(previous) || previous === '(';
}

/** Text to uncontracted Unified English Braille. */
export function encodeBraille(
  text: string,
  capitals: Options['capitals'] = 'mark',
): { output: string; folded: string[]; kept: string[] } {
  const folded = new Set<string>();
  const kept = new Set<string>();
  const out: string[] = [];
  // Code points after NFC, so a letter typed with a combining accent is one character.
  const chars = Array.from(text.normalize('NFC'));
  let numeric = false;
  let wordInCapitals = false;
  /** Where the current word's capitalised-word indicator goes, or -1. */
  let capitalsAt = -1;

  for (let i = 0; i < chars.length; i += 1) {
    const raw = chars[i] ?? '';
    if (WHITESPACE.test(raw)) {
      out.push(raw);
      numeric = false;
      wordInCapitals = false;
      continue;
    }
    if (i === 0 || WHITESPACE.test(chars[i - 1] ?? ' ')) {
      // A word with two or more letters, all capitals, takes one capitalised-word
      // indicator, directly before its first letter.
      let letters = 0;
      let upper = true;
      let first = -1;
      for (let j = i; j < chars.length && !WHITESPACE.test(chars[j] ?? ' '); j += 1) {
        const base = baseLetter(chars[j] ?? '');
        if (!isLatinLetter(base)) continue;
        if (first < 0) first = j;
        letters += 1;
        if (base !== base.toUpperCase()) upper = false;
      }
      wordInCapitals = capitals === 'mark' && letters >= 2 && upper;
      capitalsAt = wordInCapitals ? first : -1;
    }
    if (i === capitalsAt) {
      out.push(CAPITAL_WORD);
      numeric = false;
    }
    const code = raw.charCodeAt(0);
    if (raw.length === 1 && code >= 48 && code <= 57) {
      if (!numeric) out.push(NUMBER_SIGN);
      numeric = true;
      out.push(LETTERS[(code - 48 + 9) % 10] ?? UNKNOWN);
      continue;
    }
    if (numeric && (raw === '.' || raw === ',')) {
      out.push(raw === '.' ? PERIOD : COMMA);
      continue;
    }
    const base = baseLetter(raw);
    if (isLatinLetter(base)) {
      if (base !== raw) folded.add(raw);
      const lower = base.toLowerCase();
      const isUpper = lower !== base;
      if (isUpper && capitals === 'mark' && !wordInCapitals) {
        out.push(CAPITAL);
        numeric = false;
      }
      if (numeric && lower.charCodeAt(0) - A < 10) out.push(GRADE_1);
      numeric = false;
      out.push(LETTERS[lower.charCodeAt(0) - A] ?? UNKNOWN);
      continue;
    }
    numeric = false;
    const plain = ALIASES.get(raw) ?? raw;
    if (plain === '"') {
      out.push(opensAt(chars[i - 1]) ? OPEN_QUOTE : CLOSE_QUOTE);
      continue;
    }
    const sign = SYMBOLS.get(plain);
    if (sign !== undefined) {
      out.push(sign);
      continue;
    }
    kept.add(raw);
    out.push(raw);
  }
  return { output: out.join(''), folded: [...folded], kept: [...kept] };
}

const SINGLE: ReadonlyMap<string, string> = (() => {
  const map = new Map<string, string>();
  for (const [char, sign] of SYMBOLS) if (sign.length === 1) map.set(sign, char);
  map.set(CLOSE_QUOTE, '"');
  // The question mark and the opening quote share a cell; position decides.
  map.delete(OPEN_QUOTE);
  return map;
})();

const DOUBLE: ReadonlyMap<string, string> = (() => {
  const map = new Map<string, string>();
  for (const [char, sign] of SYMBOLS) if (sign.length === 2) map.set(sign, char);
  return map;
})();

const LETTER_OF: ReadonlyMap<string, number> = new Map(LETTERS.map((sign, i) => [sign, i]));

function isBraille(char: string): boolean {
  const code = char.charCodeAt(0);
  return char.length === 1 && code >= 0x2800 && code <= 0x28ff;
}

/** Uncontracted Unified English Braille back to text. */
export function decodeBraille(braille: string): { output: string; unknown: string[] } {
  const unknown = new Set<string>();
  const out: string[] = [];
  let numeric = false;
  let wordInCapitals = false;
  let capitalNext = false;
  let i = 0;
  const previousOut = () => {
    const last = out[out.length - 1];
    return last === undefined ? undefined : last.slice(-1);
  };

  while (i < braille.length) {
    const char = braille.charAt(i);
    const next = braille.charAt(i + 1);
    if (char === BLANK || WHITESPACE.test(char)) {
      out.push(char === BLANK ? ' ' : char);
      numeric = false;
      wordInCapitals = false;
      capitalNext = false;
      i += 1;
      continue;
    }
    if (!isBraille(char)) {
      out.push(char);
      numeric = false;
      i += 1;
      continue;
    }
    const letter = LETTER_OF.get(char);
    if (numeric) {
      if (letter !== undefined && letter < 10) {
        out.push(String((letter + 1) % 10));
        i += 1;
        continue;
      }
      if (char === COMMA || char === PERIOD) {
        out.push(char === COMMA ? ',' : '.');
        i += 1;
        continue;
      }
      numeric = false;
      if (char === GRADE_1) {
        i += 1;
        continue;
      }
    }
    if (char === NUMBER_SIGN) {
      numeric = true;
      i += 1;
      continue;
    }
    const pair = DOUBLE.get(char + next);
    if (pair !== undefined) {
      out.push(pair);
      i += 2;
      continue;
    }
    if (char === CAPITAL && next === CAPITAL) {
      wordInCapitals = true;
      i += 2;
      continue;
    }
    if (char === CAPITAL) {
      capitalNext = true;
      i += 1;
      continue;
    }
    if (char === GRADE_1) {
      i += 1;
      continue;
    }
    if (letter !== undefined) {
      const lower = String.fromCharCode(A + letter);
      out.push(wordInCapitals || capitalNext ? lower.toUpperCase() : lower);
      capitalNext = false;
      i += 1;
      continue;
    }
    if (char === OPEN_QUOTE) {
      out.push(opensAt(previousOut()) ? '"' : '?');
      i += 1;
      continue;
    }
    const symbol = SINGLE.get(char);
    if (symbol !== undefined) {
      out.push(symbol);
      i += 1;
      continue;
    }
    unknown.add(char);
    out.push(UNKNOWN);
    i += 1;
  }
  return { output: out.join(''), unknown: [...unknown] };
}

function listOf(items: readonly string[]): string {
  const shown = items.slice(0, LIST_MAX).map((item) => `“${item}”`);
  return items.length > LIST_MAX ? `${shown.join(' ')} …` : shown.join(' ');
}

/** The tool's transformation in either direction. */
export function translate(input: string, options: Options): Translation {
  if (options.direction === 'decode') {
    const { output, unknown } = decodeBraille(input);
    return unknown.length > 0
      ? { output, notice: { tone: 'warn', text: s.unknownCells(listOf(unknown), unknown.length) } }
      : { output };
  }
  const { output, folded, kept } = encodeBraille(input, options.capitals);
  const notes: string[] = [];
  if (folded.length > 0) notes.push(s.folded(listOf(folded), folded.length));
  if (kept.length > 0) notes.push(s.kept(listOf(kept), kept.length));
  return notes.length > 0
    ? { output, notice: { tone: kept.length > 0 ? 'warn' : 'info', text: notes.join(' ') } }
    : { output };
}
