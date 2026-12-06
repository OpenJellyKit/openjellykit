/**
 * Unified English Braille, uncontracted (grade 1): the cells this tool writes
 * and reads, written as dot numbers so they can be checked against the UEB
 * rulebook. Unicode braille patterns start at U+2800 and dot n adds 2^(n-1).
 */

/** The Unicode braille pattern for a cell given as dot numbers, e.g. '145' is ⠙. */
export function cell(dots: string): string {
  let bits = 0;
  for (const dot of dots) bits |= 1 << (Number(dot) - 1);
  return String.fromCharCode(0x2800 + bits);
}

/** Several cells, dot groups separated by spaces: '456 34' is ⠸⠌. */
export function cells(groups: string): string {
  return groups.split(' ').map(cell).join('');
}

const LETTER_DOTS = [
  '1',
  '12',
  '14',
  '145',
  '15',
  '124',
  '1245',
  '125',
  '24',
  '245',
  '13',
  '123',
  '134',
  '1345',
  '135',
  '1234',
  '12345',
  '1235',
  '234',
  '2345',
  '136',
  '1236',
  '2456',
  '1346',
  '13456',
  '1356',
];

/** a to z. The first ten double as the digits 1 to 9 and 0 after a number sign. */
export const LETTERS: readonly string[] = LETTER_DOTS.map(cell);

export const NUMBER_SIGN = cell('3456');
export const CAPITAL = cell('6');
export const CAPITAL_WORD = CAPITAL + CAPITAL;
/** Ends numeric mode before a letter a to j, which would otherwise read as a digit. */
export const GRADE_1 = cell('56');
export const COMMA = cell('2');
export const PERIOD = cell('256');
export const OPEN_QUOTE = cell('236');
export const CLOSE_QUOTE = cell('356');
export const BLANK = cell('');

/** Punctuation and symbols with a fixed UEB sign. Quotes depend on position and are separate. */
export const SYMBOLS: ReadonlyMap<string, string> = new Map([
  [',', COMMA],
  [';', cell('23')],
  [':', cell('25')],
  ['.', PERIOD],
  ['!', cell('235')],
  ['?', cell('236')],
  ["'", cell('3')],
  ['-', cell('36')],
  ['(', cells('5 126')],
  [')', cells('5 345')],
  ['/', cells('456 34')],
  ['&', cells('4 12346')],
  ['@', cells('4 1')],
  ['#', cells('456 1456')],
  ['%', cells('46 356')],
  ['*', cells('5 35')],
  ['+', cells('5 235')],
  ['=', cells('5 2356')],
  ['$', cells('4 234')],
  ['—', cells('6 36')],
]);

/** Typographic forms written with the same sign as their plain counterpart. */
export const ALIASES: ReadonlyMap<string, string> = new Map([
  ['’', "'"],
  ['‘', "'"],
  ['–', '—'],
  ['“', '"'],
  ['”', '"'],
]);
