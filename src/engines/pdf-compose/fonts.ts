import { code } from '@/lib/strings';
import { s } from './strings';

/**
 * Faces, character coverage and the metrics the layout measures with. Pure:
 * the real metrics (fontkit) are built in draw.ts; tests use a fixed-width fake.
 */

/** Liberation Sans in its four styles, the standard Courier fonts, and a font the person supplied. */
export type Face =
  | 'sans'
  | 'sans-bold'
  | 'sans-italic'
  | 'sans-bold-italic'
  | 'mono'
  | 'mono-bold'
  | 'mono-italic'
  | 'mono-bold-italic'
  | 'custom';

export const SANS_FACES = ['sans', 'sans-bold', 'sans-italic', 'sans-bold-italic'] as const;
export type SansFace = (typeof SANS_FACES)[number];

/** The Liberation Sans file for each face, as named in pdf.js's standard_fonts folder. */
export const SANS_FILES: Readonly<Record<SansFace, string>> = {
  sans: code`LiberationSans-Regular.ttf`,
  'sans-bold': code`LiberationSans-Bold.ttf`,
  'sans-italic': code`LiberationSans-Italic.ttf`,
  'sans-bold-italic': code`LiberationSans-BoldItalic.ttf`,
};

export type TextStyle = { bold?: boolean; italic?: boolean; mono?: boolean };

export function sansFace(style: TextStyle): SansFace {
  if (style.bold && style.italic) return 'sans-bold-italic';
  if (style.bold) return 'sans-bold';
  if (style.italic) return 'sans-italic';
  return 'sans';
}

export function monoFace(style: TextStyle): Face {
  if (style.bold && style.italic) return 'mono-bold-italic';
  if (style.bold) return 'mono-bold';
  if (style.italic) return 'mono-italic';
  return 'mono';
}

// Windows-1252 beyond Latin-1: with U+0020–U+007E and U+00A0–U+00FF, all the
// standard PDF fonts can draw.
const WIN_ANSI_EXTRA = new Set('€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ');

export function isWinAnsi(character: string): boolean {
  const point = character.codePointAt(0) ?? 0;
  return (
    (point >= 0x20 && point <= 0x7e) ||
    (point >= 0xa0 && point <= 0xff) ||
    WIN_ANSI_EXTRA.has(character)
  );
}

/** True when every character (line breaks aside) can be drawn with the standard Courier fonts. */
export function allWinAnsi(text: string): boolean {
  for (const character of text) if (character !== '\n' && !isWinAnsi(character)) return false;
  return true;
}

/**
 * Scripts written right to left, or whose letters change shape and order with
 * their neighbours. Drawing them glyph by glyph, as this engine does, gives
 * text that looks plausible and reads wrong, so they are refused instead.
 */
const COMPLEX_SCRIPTS: readonly [name: string, pattern: RegExp][] = [
  [s.scriptHebrew, /[֐-׿יִ-ﭏ]/u],
  // The presentation forms end at U+FEFE: U+FEFF is the byte order mark, not a letter.
  [s.scriptArabic, /[؀-ۿݐ-ݿࡰ-ࣿﭐ-﷿ﹰ-\uFEFE]/u],
  [s.scriptSyriac, /[܀-ݏࡠ-࡯]/u],
  [s.scriptThaana, /[ހ-޿]/u],
  [s.scriptNKo, /[߀-߿]/u],
  [s.scriptDevanagari, /[ऀ-ॿ꣠-ꣿ]/u],
  [s.scriptBengali, /[ঀ-৿]/u],
  [s.scriptGurmukhi, /[਀-੿]/u],
  [s.scriptGujarati, /[઀-૿]/u],
  [s.scriptOriya, /[଀-୿]/u],
  [s.scriptTamil, /[஀-௿]/u],
  [s.scriptTelugu, /[ఀ-౿]/u],
  [s.scriptKannada, /[ಀ-೿]/u],
  [s.scriptMalayalam, /[ഀ-ൿ]/u],
  [s.scriptSinhala, /[඀-෿]/u],
  [s.scriptThai, /[฀-๿]/u],
  [s.scriptLao, /[຀-໿]/u],
  [s.scriptTibetan, /[ༀ-࿿]/u],
  [s.scriptMyanmar, /[က-႟ꩠ-ꩿ]/u],
  [s.scriptKhmer, /[ក-៿᧠-᧿]/u],
  [s.scriptMongolian, /[᠀-᢯]/u],
  [s.scriptJavanese, /[ꦀ-꧟]/u],
  [s.scriptBalinese, /[ᬀ-᭿]/u],
];

/** The names of the complex scripts that occur in `text`, in a fixed order. */
export function complexScripts(text: string): string[] {
  return COMPLEX_SCRIPTS.filter(([, pattern]) => pattern.test(text)).map(([name]) => name);
}

/** Bidirectional controls and marks: invisible, and meaningless without bidi layout. */
const INVISIBLE = /[​-‏‪-‮⁠-⁤⁦-⁩﻿­]/gu;

/**
 * Text in the form the PDF holds: composed accents, tabs as spaces, no
 * zero-width or direction controls, and no other control characters. Line
 * breaks ("\n") are kept for the layout to act on.
 */
export function cleanText(text: string, tabSize = 4): string {
  return text
    .normalize('NFC')
    .replace(/\r\n?|[\u2028\u2029]/g, '\n')
    .replace(/\t/g, ' '.repeat(tabSize))
    .replace(INVISIBLE, '')
    .replace(/[\u0000-\u0009\u000B-\u001F\u007F-\u009F]/g, '');
}

/**
 * What the layout needs to know about fonts. `faceFor` picks the face that
 * draws a character in a style (the chosen face, then Liberation Sans, then
 * the person's font), or null when none can.
 */
export interface FontMetrics {
  faceFor(character: string, style: TextStyle): Face | null;
  /** Advance width of `text` in `face` at `size` points. */
  widthOf(text: string, face: Face, size: number): number;
}

/** Per-character fallback, given which faces cover which characters. */
export function pickFace(
  character: string,
  style: TextStyle,
  covers: (face: Face, character: string) => boolean,
): Face | null {
  if (style.mono && isWinAnsi(character)) return monoFace(style);
  const sans = sansFace(style);
  if (covers(sans, character)) return sans;
  if (sans !== 'sans' && covers('sans', character)) return 'sans';
  if (covers('custom', character)) return 'custom';
  return null;
}

/**
 * Splits text into runs that one face draws, by `faceFor`. Characters no face
 * covers are passed to `missing` and dropped.
 */
export function splitByFace(
  text: string,
  style: TextStyle,
  metrics: FontMetrics,
  missing?: (character: string) => void,
): { text: string; face: Face }[] {
  const runs: { text: string; face: Face }[] = [];
  let current: { text: string; face: Face } | null = null;
  for (const character of text) {
    const face = metrics.faceFor(character, style);
    if (face === null) {
      missing?.(character);
      continue;
    }
    if (current && current.face === face) current.text += character;
    else {
      current = { text: character, face };
      runs.push(current);
    }
  }
  return runs;
}
