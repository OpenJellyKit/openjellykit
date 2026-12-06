import type { Tone } from '@/lib/readout';
import type { Options } from './options';
import { DECODE, keyOf, LETTERS, PLAIN_DIGITS, RADIO_DIGITS } from './alphabet';
import { s } from './strings';

export type Translation = { output: string; notice?: { tone: Tone; text: string } };

const WORD_BREAK = ' / ';

/** Punctuation and symbols (emoji included) are kept as they are without remark. */
const SILENT = /^[\p{P}\p{S}\p{M}\p{Cf}]+$/u;

let segmenter: Intl.Segmenter | null | undefined;

/** A word's characters as a reader sees them, so an emoji is not split apart. */
function characters(word: string): string[] {
  if (/^[\x00-\x7f]*$/.test(word)) return word.split('');
  if (segmenter === undefined) {
    segmenter =
      typeof Intl !== 'undefined' && typeof Intl.Segmenter === 'function'
        ? new Intl.Segmenter(undefined, { granularity: 'grapheme' })
        : null;
  }
  return segmenter ? Array.from(segmenter.segment(word), (part) => part.segment) : Array.from(word);
}

function casing(word: string, wordCase: Options['wordCase']): string {
  if (wordCase === 'upper') return word.toUpperCase();
  if (wordCase === 'lower') return word.toLowerCase();
  return word;
}

/** Spells text as code words. Characters with no code word are kept as written. */
export function encodeNato(
  text: string,
  digits: Options['digits'] = 'plain',
  wordCase: Options['wordCase'] = 'title',
): { output: string; folded: string[]; kept: string[] } {
  const folded = new Set<string>();
  const kept = new Set<string>();
  const numbers = digits === 'radio' ? RADIO_DIGITS : PLAIN_DIGITS;
  const spell = (char: string): string => {
    const code = char.charCodeAt(0);
    if (char.length === 1 && code >= 48 && code <= 57) {
      return casing(numbers[code - 48] ?? char, wordCase);
    }
    const upper = char.toUpperCase();
    if (upper.length === 1 && upper >= 'A' && upper <= 'Z') {
      return casing(LETTERS[upper.charCodeAt(0) - 65] ?? char, wordCase);
    }
    const base = char.normalize('NFD').replace(/\p{M}/gu, '').toUpperCase();
    if (base.length === 1 && base >= 'A' && base <= 'Z') {
      folded.add(char);
      return casing(LETTERS[base.charCodeAt(0) - 65] ?? char, wordCase);
    }
    if (!SILENT.test(char)) kept.add(char);
    return char;
  };
  const lines = text.split(/\r\n|\n|\r/).map((line) =>
    line
      .split(/\s+/u)
      .filter(Boolean)
      .map((word) => characters(word.normalize('NFC')).map(spell).join(' '))
      .join(WORD_BREAK),
  );
  return { output: lines.join('\n'), folded: [...folded], kept: [...kept] };
}

/** Reads code words back into text. Words are split at a slash; line breaks are kept. */
export function decodeNato(text: string): { output: string; unknown: string[] } {
  const unknown = new Set<string>();
  const read = (token: string): string => {
    const key = keyOf(token);
    if (key === '') return token;
    if (/^\d+$/u.test(key)) return key;
    const found = DECODE.get(key);
    if (found !== undefined) return found;
    unknown.add(token);
    return '�';
  };
  const lines = text.split(/\r\n|\n|\r/).map((line) =>
    line
      .split('/')
      .map((word) => word.split(/\s+/u).filter(Boolean).map(read).join(''))
      .filter(Boolean)
      .join(' '),
  );
  return { output: lines.join('\n'), unknown: [...unknown] };
}

const LIST_MAX = 20;

function listOf(items: readonly string[]): string {
  const shown = items.slice(0, LIST_MAX).map((item) => `“${item}”`);
  return items.length > LIST_MAX ? `${shown.join(' ')} …` : shown.join(' ');
}

/** The tool's transformation in either direction. */
export function translate(input: string, options: Options): Translation {
  if (options.direction === 'decode') {
    const { output, unknown } = decodeNato(input);
    return unknown.length > 0
      ? { output, notice: { tone: 'warn', text: s.unknownWords(listOf(unknown), unknown.length) } }
      : { output };
  }
  const { output, folded, kept } = encodeNato(input, options.digits, options.wordCase);
  const notes: string[] = [];
  if (folded.length > 0) notes.push(s.folded(listOf(folded), folded.length));
  if (kept.length > 0) notes.push(s.kept(listOf(kept), kept.length));
  return notes.length > 0
    ? { output, notice: { tone: kept.length > 0 ? 'warn' : 'info', text: notes.join(' ') } }
    : { output };
}
