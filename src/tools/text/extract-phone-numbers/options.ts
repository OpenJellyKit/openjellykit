import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  format: field.segmented(
    s.format,
    { written: s.asWritten, digits: s.digitsOnly, e164: s.e164 },
    'written',
  ),
  countryCode: field.text(s.countryCode, '', {
    placeholder: '44',
    inputMode: 'numeric',
    maxLength: 4,
    help: s.countryCodeHelp,
    when: (values) => values.format === 'e164',
  }),
  dropTrunkZero: field.toggle(s.dropTrunkZero, true, {
    help: s.dropTrunkZeroHelp,
    when: (values) => values.format === 'e164',
  }),
  unique: field.toggle(s.unique, true),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
