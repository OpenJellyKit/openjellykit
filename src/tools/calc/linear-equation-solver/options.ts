import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

/** Ten equations in ten unknowns with long coefficients fit with room to spare. */
export const MAX_LENGTH = 4000;

export const fields = {
  mode: field.segmented(s.mode, { equations: s.equations, matrix: s.matrix }, 'equations'),
  equations: field.text(s.equationsLabel, '2x + y - z = 8\n-3x - y + 2z = -11\n-2x + y + 2z = -3', {
    multiline: true,
    mono: true,
    maxLength: MAX_LENGTH,
    placeholder: s.equationsPlaceholder,
    help: s.equationsHelp,
    when: (v) => v.mode === 'equations',
  }),
  matrix: field.text(s.matrixLabel, '2 1 -1 8\n-3 -1 2 -11\n-2 1 2 -3', {
    multiline: true,
    mono: true,
    maxLength: MAX_LENGTH,
    placeholder: s.matrixPlaceholder,
    help: s.matrixHelp,
    when: (v) => v.mode === 'matrix',
  }),
  style: field.segmented(s.style, { fraction: s.fractions, decimal: s.decimals }, 'fraction'),
} satisfies Fields;

export type Inputs = FieldValues<typeof fields>;
