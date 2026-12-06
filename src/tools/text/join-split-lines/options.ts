import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

const joining = (v: Record<string, unknown>) => v.mode === 'join';
const splitting = (v: Record<string, unknown>) => v.mode === 'split';

export const fields = {
  mode: field.segmented(s.mode, { join: s.join, split: s.split }, 'join'),
  separator: field.text(s.separator, ', ', {
    placeholder: s.separatorPlaceholder,
    maxLength: 1000,
    when: joining,
  }),
  delimiter: field.text(s.delimiter, ',', {
    placeholder: s.separatorPlaceholder,
    maxLength: 1000,
    when: splitting,
  }),
  trim: field.toggle(s.trim, true),
  skipEmpty: field.toggle(s.skipEmpty, true),
  escapes: field.toggle(s.escapes, true, { help: s.escapesHelp }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
