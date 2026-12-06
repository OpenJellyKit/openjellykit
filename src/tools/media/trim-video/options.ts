import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  start: field.text(s.start, '0:00', { mono: true, placeholder: '0:00', inputMode: 'decimal' }),
  end: field.text(s.end, '', {
    mono: true,
    placeholder: s.endPlaceholder,
    inputMode: 'decimal',
    help: s.timeHelp,
  }),
  cut: field.segmented(s.cut, { fast: s.fast, exact: s.exact }, 'fast', { help: s.cutHelp }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
