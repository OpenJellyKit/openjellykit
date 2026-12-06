import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  start: field.text(s.startAt, '0:00', { mono: true, placeholder: '0:00', inputMode: 'text' }),
  end: field.text(s.endAt, '', {
    mono: true,
    placeholder: s.endOfFile,
    help: s.forExample130Or,
  }),
  format: field.select(s.saveAs, { wav: s.wav16, wav24: s.wav24, wav32f: s.wav32f }, 'wav'),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
