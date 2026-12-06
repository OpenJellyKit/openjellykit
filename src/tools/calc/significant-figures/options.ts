import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const MAX_FIGURES = 50;
export const MAX_LENGTH = 200;

export const fields = {
  number: field.text(s.number, '0.004560', {
    mono: true,
    maxLength: MAX_LENGTH,
    inputMode: 'decimal',
    placeholder: s.numberPlaceholder,
    help: s.numberHelp,
  }),
  figures: field.number(s.figures, 2, {
    min: 1,
    max: MAX_FIGURES,
    step: 1,
    help: s.figuresHelp(MAX_FIGURES),
  }),
  mode: field.segmented(s.mode, { 'half-up': s.halfUp, 'half-even': s.halfEven }, 'half-up'),
} satisfies Fields;

export type Inputs = FieldValues<typeof fields>;
