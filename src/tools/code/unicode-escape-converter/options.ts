import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  mode: field.segmented(s.direction, { encode: s.encode, decode: s.decode }, 'encode'),
  style: field.select(
    s.style,
    { js: s.js, es6: s.es6, htmlDec: s.htmlDec, htmlHex: s.htmlHex, css: s.css },
    'js',
  ),
  scope: field.segmented(s.scope, { nonAscii: s.nonAscii, all: s.all }, 'nonAscii', {
    help: s.scopeHelp,
    when: (values) => values.mode === 'encode',
  }),
  uppercase: field.toggle(s.uppercase, false, {
    when: (values) => values.mode === 'encode' && values.style !== 'htmlDec',
  }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
