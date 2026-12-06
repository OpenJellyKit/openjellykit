import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  known: field.text(s.knownWords, '', {
    placeholder: s.knownWordsPlaceholder,
    maxLength: 1000,
    help: s.knownWordsHelp,
  }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
