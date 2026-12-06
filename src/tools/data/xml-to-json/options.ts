import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  attributes: field.segmented(
    s.attributes,
    { prefix: s.prefixed, group: s.grouped, drop: s.dropped },
    'prefix',
  ),
  prefix: field.text(s.prefix, '@', {
    mono: true,
    maxLength: 16,
    help: s.prefixHelp,
    when: (values) => values.attributes === 'prefix',
  }),
  textKey: field.text(s.textKey, '#text', { mono: true, maxLength: 32, help: s.textKeyHelp }),
  text: field.segmented(s.text, { compact: s.asStrings, always: s.asObjects }, 'compact'),
  arrays: field.segmented(s.arrays, { repeated: s.repeated, always: s.always }, 'repeated', {
    help: s.arraysHelp,
  }),
  detectTypes: field.toggle(s.detectTypes, false),
  trim: field.toggle(s.trim, true),
  indent: field.segmented(s.indent, { '2': s.twoSpaces, '4': s.fourSpaces, min: s.minified }, '2'),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
