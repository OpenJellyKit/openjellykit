/**
 * Unicode text styles engine: writes ordinary text in look-alike Unicode
 * characters (mathematical bold, script, circled, small capitals, upside down,
 * combining strike and underline marks) and turns such text back into plain
 * letters.
 *
 * Used by the fancy text generator and its style routes, and by the fancy to
 * plain text converter. Synchronous, dependency-free, no DOM.
 */
import {
  FLIP,
  MAPPED_STYLES,
  MARKS,
  STRIPPABLE_MARKS,
  plainOverrides,
  type CharMap,
} from './tables';

export type MappedStyleId = keyof typeof MAPPED_STYLES;
export type MarkStyleId = keyof typeof MARKS;
export type StyleId = MappedStyleId | MarkStyleId | 'upsideDown';

export const STYLE_IDS: readonly StyleId[] = [
  ...(Object.keys(MAPPED_STYLES) as MappedStyleId[]),
  'upsideDown',
  ...(Object.keys(MARKS) as MarkStyleId[]),
];

const COMBINING = /^\p{M}+$/u;
const LINE_BREAK = /[\n\r\u2028\u2029]/;

/** Splits into user-perceived characters, so emoji and accented letters stay whole. */
function graphemes(text: string): string[] {
  if (typeof Intl !== 'undefined' && 'Segmenter' in Intl) {
    const segmenter = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
    return Array.from(segmenter.segment(text), (part) => part.segment);
  }
  return Array.from(text);
}

/**
 * Maps one code point. An accented Latin letter is split into its base letter
 * and its accents, so that "é" in bold is a bold "e" carrying the accent.
 */
function mapChar(char: string, map: CharMap): string {
  const direct = map.get(char);
  if (direct !== undefined) return direct;
  if (char.charCodeAt(0) < 0x80) return char;
  const decomposed = char.normalize('NFD');
  const base = String.fromCodePoint(decomposed.codePointAt(0) ?? 0);
  const rest = decomposed.slice(base.length);
  const mapped = map.get(base);
  if (mapped !== undefined && rest && COMBINING.test(rest)) return mapped + rest;
  return char;
}

function mapText(text: string, map: CharMap): string {
  let out = '';
  for (const char of text) out += mapChar(char, map);
  return out;
}

/** Maps the first code point of each character cluster and reverses the clusters. */
function rotate(text: string, map: CharMap): string {
  return graphemes(text)
    .map((cluster) => {
      const first = String.fromCodePoint(cluster.codePointAt(0) ?? 0);
      const rest = cluster.slice(first.length);
      // \r\n is one cluster; it must stay in that order.
      if (LINE_BREAK.test(first)) return cluster;
      return mapChar(first, map) + rest;
    })
    .reverse()
    .join('');
}

/** Turns text 180 degrees: each character becomes its rotated look-alike and the order reverses. */
export function flipText(text: string): string {
  return rotate(text, FLIP);
}

const UNFLIP: CharMap = new Map(Array.from(FLIP, ([plain, flipped]) => [flipped, plain]));

/** Undoes `flipText`. Characters with no rotated form are kept, in reversed order. */
export function unflipText(text: string): string {
  return rotate(text, UNFLIP);
}

function addMark(text: string, mark: number): string {
  const combining = String.fromCodePoint(mark);
  return graphemes(text)
    .map((cluster) =>
      LINE_BREAK.test(cluster) || cluster === '\t' ? cluster : cluster + combining,
    )
    .join('');
}

/** Writes `text` in one style. Characters a style has no form for are kept as they are. */
export function applyStyle(text: string, style: StyleId): string {
  if (style === 'upsideDown') return flipText(text);
  if (style in MARKS) return addMark(text, MARKS[style as MarkStyleId]);
  return mapText(text, MAPPED_STYLES[style as MappedStyleId]);
}

/** Whether a style has its own form for capitals, small letters and digits. */
export function styleCoverage(style: StyleId): { letters: boolean; digits: boolean } {
  if (style === 'upsideDown' || style in MARKS) return { letters: true, digits: true };
  const map = MAPPED_STYLES[style as MappedStyleId];
  return { letters: map.has('a') && map.has('A'), digits: map.has('5') };
}

export type PlainOptions = {
  /** Remove strike, underline, slash and overline marks. */
  stripMarks: boolean;
  /** Treat the text as upside down: rotate it back first. */
  unflip: boolean;
  /** Also apply full NFKC normalisation to everything else (ligatures, fractions, symbols). */
  normalizeAll: boolean;
};

export type PlainResult = { text: string; converted: number };

/*
 * Blocks whose characters are styled letters and digits. Only these are
 * converted by default, so that "½" in a recipe or the ligature "ﬁ" is not
 * touched unless the person asks for full normalisation.
 */
const STYLED_RANGES: ReadonlyArray<readonly [number, number]> = [
  [0x00b2, 0x00b3],
  [0x00b9, 0x00b9],
  [0x02b0, 0x02b8],
  [0x02e0, 0x02e4],
  [0x1d2c, 0x1d6a],
  [0x1d9b, 0x1dbf],
  [0x2070, 0x209f],
  [0x2100, 0x214f],
  [0x2460, 0x24ff],
  [0x3000, 0x3000],
  [0xff01, 0xff5e],
  [0x1d400, 0x1d7ff],
  [0x1f100, 0x1f1ff],
];

function isStyledCode(code: number): boolean {
  return STYLED_RANGES.some(([from, to]) => code >= from && code <= to);
}

const PARENTHESIZED = /^\((.+)\)$/u;
const ONE_CHARACTER = /^[\s\S]$/u;
const DIGITS = /^\d+$/;

let overrides: Map<string, string> | null = null;

/** The plain form of one styled character, or null when it has none. */
function plainChar(char: string): string | null {
  overrides ??= plainOverrides();
  const override = overrides.get(char);
  if (override !== undefined) return override;
  const code = char.codePointAt(0) ?? 0;
  if (!isStyledCode(code)) return null;
  let plain = char.normalize('NFKC');
  if (plain === char) return null;
  plain = PARENTHESIZED.exec(plain)?.[1] ?? plain;
  // Symbols such as ™ or ℅ decompose into several letters; they are not styled text.
  return ONE_CHARACTER.test(plain) || DIGITS.test(plain) ? plain : null;
}

/** Turns styled Unicode text back into ordinary letters and digits. */
export function toPlainText(text: string, options: PlainOptions): PlainResult {
  let converted = 0;
  let source = text;
  if (options.unflip) {
    const unflipped = unflipText(source);
    for (const char of source) if (UNFLIP.has(char)) converted++;
    source = unflipped;
  }
  let out = '';
  for (const char of source) {
    const code = char.codePointAt(0) ?? 0;
    if (options.stripMarks && STRIPPABLE_MARKS.has(code)) {
      converted++;
      continue;
    }
    const plain = plainChar(char);
    if (plain === null) {
      out += char;
    } else {
      out += plain;
      converted++;
    }
  }
  if (options.normalizeAll) {
    const normalized = out.normalize('NFKC');
    if (normalized !== out) {
      // Count what full normalisation changed on top of the styled letters.
      for (const char of out) if (char.normalize('NFKC') !== char) converted++;
    }
    out = normalized;
  }
  return { text: out, converted };
}
