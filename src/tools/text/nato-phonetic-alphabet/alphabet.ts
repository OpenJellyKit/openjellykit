/* eslint-disable toolbox/no-hardcoded-strings -- the code words are a fixed international standard, spelled as the standard spells them, not language to translate. */

/** A word as the decoder looks it up: lower case, letters and digits only. */
export function keyOf(word: string): string {
  return word.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
}

/*
 * The code words are fixed vocabulary from the ICAO / ITU / NATO radiotelephony
 * spelling alphabet, not language to translate: the whole point is that they
 * are the same everywhere. ICAO spells two of them unusually (Alfa, Juliett)
 * so that speakers of any language say them right.
 */
export const LETTERS = [
  'Alfa',
  'Bravo',
  'Charlie',
  'Delta',
  'Echo',
  'Foxtrot',
  'Golf',
  'Hotel',
  'India',
  'Juliett',
  'Kilo',
  'Lima',
  'Mike',
  'November',
  'Oscar',
  'Papa',
  'Quebec',
  'Romeo',
  'Sierra',
  'Tango',
  'Uniform',
  'Victor',
  'Whiskey',
  'X-ray',
  'Yankee',
  'Zulu',
] as const;

export const PLAIN_DIGITS = [
  'Zero',
  'One',
  'Two',
  'Three',
  'Four',
  'Five',
  'Six',
  'Seven',
  'Eight',
  'Nine',
] as const;

/** ICAO radiotelephony pronunciation of the digits (Annex 10). */
export const RADIO_DIGITS = [
  'Zero',
  'One',
  'Two',
  'Tree',
  'Fower',
  'Fife',
  'Six',
  'Seven',
  'Eight',
  'Niner',
] as const;

/** Every spelling read back, lower-cased: the official ones and the common variants. */
export const DECODE: ReadonlyMap<string, string> = new Map([
  ...LETTERS.map((word, i) => [keyOf(word), String.fromCharCode(65 + i)] as const),
  ['alpha', 'A'],
  ['juliet', 'J'],
  ['xray', 'X'],
  ['whisky', 'W'],
  ...PLAIN_DIGITS.map((word, i) => [word.toLowerCase(), String(i)] as const),
  ...RADIO_DIGITS.map((word, i) => [word.toLowerCase(), String(i)] as const),
  ['nadazero', '0'],
  ['unaone', '1'],
  ['bissotwo', '2'],
  ['terrathree', '3'],
  ['kartefour', '4'],
  ['pantafive', '5'],
  ['soxisix', '6'],
  ['setteseven', '7'],
  ['oktoeight', '8'],
  ['novenine', '9'],
]);
