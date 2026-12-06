import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  mode: field.segmented(s.mode, { hide: s.hide, reveal: s.reveal }, 'hide'),
  message: field.text(s.message, '', {
    multiline: true,
    maxLength: 100_000,
    placeholder: s.messagePlaceholder,
    when: (values) => values.mode === 'hide',
  }),
  password: field.text(s.password, '', {
    maxLength: 1000,
    help: s.passwordHelp,
  }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
