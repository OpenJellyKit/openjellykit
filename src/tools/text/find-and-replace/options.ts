import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  find: field.text(s.find, '', { placeholder: s.findPlaceholder, mono: true }),
  replace: field.text(s.replace, '', { placeholder: s.replacePlaceholder, mono: true }),
  regex: field.toggle(s.regex, false, { help: s.regexHelp }),
  matchCase: field.toggle(s.matchCase, false),
  wholeWord: field.toggle(s.wholeWord, false),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
