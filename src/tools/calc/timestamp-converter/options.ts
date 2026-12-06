import { field, type Fields } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  input: field.text(s.timestampOrDate, '1767225600', {
    mono: true,
    placeholder: s.n1767225600Or202601,
    help: s.aUnixTimestampIn,
  }),
} satisfies Fields;
