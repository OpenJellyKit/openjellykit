import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const MAX_FIGURES = 30;
export const MAX_LENGTH = 200;

export const fields = {
  number: field.text(s.number, '0.000045', {
    mono: true,
    maxLength: MAX_LENGTH,
    placeholder: s.numberPlaceholder,
    help: s.numberHelp,
  }),
  precision: field.segmented(s.precision, { entered: s.asEntered, round: s.round }, 'entered'),
  figures: field.number(s.figures, 3, {
    min: 1,
    max: MAX_FIGURES,
    step: 1,
    help: s.figuresHelp(MAX_FIGURES),
    when: (v) => v.precision === 'round',
  }),
} satisfies Fields;

export type Inputs = FieldValues<typeof fields>;
