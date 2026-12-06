import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  mode: field.segmented(s.direction, { encode: s.encode, decode: s.decode }, 'encode'),
  scope: field.segmented(
    s.scope,
    { component: s.component, uri: s.uri, form: s.form },
    'component',
    {
      help: s.scopeHelp,
      when: (values) => values.mode === 'encode',
    },
  ),
  plusAsSpace: field.toggle(s.plusAsSpace, false, {
    help: s.plusAsSpaceHelp,
    when: (values) => values.mode === 'decode',
  }),
} satisfies Fields;

export type UrlCodecOptions = FieldValues<typeof fields>;
