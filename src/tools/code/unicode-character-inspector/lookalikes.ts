/**
 * Letters from other scripts that are drawn the same as an ASCII letter or
 * digit in common fonts. This short list was written for this tool by looking
 * at the glyphs; it covers the substitutions most often used to fake a Latin
 * name. Characters that fold to ASCII under compatibility normalization
 * (fullwidth, mathematical, letterlike forms) are found by `normalize`
 * instead, so they are not repeated here.
 */
const PAIRS: ReadonlyArray<readonly [string, string]> = [
  // Cyrillic
  ['А', 'A'],
  ['В', 'B'],
  ['С', 'C'],
  ['Е', 'E'],
  ['Н', 'H'],
  ['І', 'I'],
  ['Ӏ', 'I'],
  ['Ј', 'J'],
  ['К', 'K'],
  ['М', 'M'],
  ['О', 'O'],
  ['Р', 'P'],
  ['Ԛ', 'Q'],
  ['Ѕ', 'S'],
  ['Т', 'T'],
  ['Х', 'X'],
  ['У', 'Y'],
  ['Ү', 'Y'],
  ['Ԝ', 'W'],
  ['З', '3'],
  ['а', 'a'],
  ['с', 'c'],
  ['ԁ', 'd'],
  ['е', 'e'],
  ['һ', 'h'],
  ['і', 'i'],
  ['ј', 'j'],
  ['ӏ', 'l'],
  ['о', 'o'],
  ['р', 'p'],
  ['ԛ', 'q'],
  ['ѕ', 's'],
  ['у', 'y'],
  ['ԝ', 'w'],
  ['х', 'x'],
  // Greek
  ['Α', 'A'],
  ['Β', 'B'],
  ['Ε', 'E'],
  ['Ζ', 'Z'],
  ['Η', 'H'],
  ['Ι', 'I'],
  ['Κ', 'K'],
  ['Μ', 'M'],
  ['Ν', 'N'],
  ['Ο', 'O'],
  ['Ρ', 'P'],
  ['Τ', 'T'],
  ['Υ', 'Y'],
  ['Χ', 'X'],
  ['ο', 'o'],
  ['ν', 'v'],
  ['ρ', 'p'],
  ['υ', 'u'],
  ['ϲ', 'c'],
  ['ϳ', 'j'],
  // Armenian
  ['հ', 'h'],
  ['ո', 'n'],
  ['ս', 'u'],
  ['օ', 'o'],
  // Cherokee
  ['Ꭺ', 'A'],
  ['Ᏼ', 'B'],
  ['Ꮯ', 'C'],
  ['Ꭰ', 'D'],
  ['Ꭼ', 'E'],
  ['Ꮐ', 'G'],
  ['Ꮋ', 'H'],
  ['Ꭻ', 'J'],
  ['Ꮶ', 'K'],
  ['Ꮮ', 'L'],
  ['Ꮇ', 'M'],
  ['Ꮲ', 'P'],
  ['Ꮪ', 'S'],
  ['Ꭲ', 'T'],
  ['Ꮩ', 'V'],
  ['Ꮃ', 'W'],
  ['Ꮓ', 'Z'],
  // Latin letters outside ASCII that read as a plain one
  ['ı', 'i'],
  ['ɑ', 'a'],
  ['ɡ', 'g'],
  ['ǀ', 'l'],
];

const TABLE = new Map<number, string>(PAIRS.map(([from, to]) => [from.codePointAt(0)!, to]));

const ASCII_ALNUM = /^[A-Za-z0-9]{1,3}$/;

/** Letter and number categories, the only ones a look-alike is reported for. */
const LETTERLIKE = /^(L.|Nd|Nl)$/;

/**
 * The ASCII text a code point is easily mistaken for, or undefined. Plain
 * ASCII is never a look-alike of itself, and accented letters are not
 * reported: they look different on purpose.
 */
export function asciiLookalike(codePoint: number, category: string): string | undefined {
  if (codePoint < 0x80) return undefined;
  const listed = TABLE.get(codePoint);
  if (listed) return listed;
  if (!LETTERLIKE.test(category)) return undefined;
  const folded = String.fromCodePoint(codePoint).normalize('NFKC');
  return ASCII_ALNUM.test(folded) ? folded : undefined;
}
