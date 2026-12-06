import { pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

export const s = defineStrings('engines/rational-matrix', {
  empty: 'Enter a matrix: one row per line, with the entries separated by spaces or commas.',
  tooManyRows: (max: number) => `A matrix can have at most ${max} rows.`,
  tooManyColumns: (max: number) => `A matrix can have at most ${max} columns.`,
  ragged: (row: number, found: number, expected: number) =>
    `Row ${row} has ${pluralize(found, 'entry', 'entries')}, but row 1 has ${expected}. Every row needs the same number of entries.`,
  badEntry: (row: number, column: number, text: string) =>
    `Row ${row}, column ${column}: “${text}” is not a number or a fraction.`,
  entryForms:
    'Write whole numbers (7), decimals (0.75) or fractions (3/4), with no spaces inside a number.',
  entryTooLarge: (row: number, column: number, digits: number) =>
    `Row ${row}, column ${column} has too many digits. Keep each numerator and denominator to ${digits} digits.`,
  sizeMismatch: (ar: number, ac: number, br: number, bc: number) =>
    `Both matrices must be the same size; these are ${ar}×${ac} and ${br}×${bc}.`,
  productMismatch: (aColumns: number, bRows: number) =>
    `To multiply A × B, A needs as many columns as B has rows; A has ${aColumns} and B has ${bRows}.`,
  notSquare: (rows: number, columns: number) =>
    `This needs a square matrix, with as many rows as columns; this one is ${rows}×${columns}.`,
  singular: 'This matrix has no inverse: its determinant is 0.',
});
