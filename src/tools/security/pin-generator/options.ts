import { field, type Fields, type FieldValues } from '@/lib/fields';
import { MAX_LENGTH, MIN_LENGTH } from './limits';
import { s } from './strings';

export const fields = {
  length: field.slider(s.length, 6, { min: MIN_LENGTH, max: MAX_LENGTH, step: 1, unit: s.digits }),
  avoidWeak: field.toggle(s.avoidWeak, true, { help: s.avoidWeakHelp }),
  unique: field.toggle(s.noRepeats, false, { help: s.noRepeatsHelp }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
