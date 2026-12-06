import { field, type Fields } from '@/lib/fields';
import { MAX_LENGTH, MIN_LENGTH } from './logic';
import { s } from './strings';

export const fields = {
  length: field.slider(s.length, 20, {
    min: MIN_LENGTH,
    max: MAX_LENGTH,
    step: 1,
    unit: s.characters,
  }),
  lowercase: field.toggle(s.lowercaseLettersAZ, true),
  uppercase: field.toggle(s.uppercaseLettersAZ, true),
  digits: field.toggle(s.digits09, true),
  symbols: field.toggle(s.symbols, true),
  excludeAmbiguous: field.toggle(s.leaveOutLookAlikes, false, {
    help: s.skipsIL1,
  }),
} satisfies Fields;
