import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  from: field.select(
    s.from,
    { auto: s.auto, env: s.env, ini: s.ini, json: s.json, yaml: s.yaml },
    'auto',
  ),
  to: field.select(s.to, { json: s.json, yaml: s.yaml, env: s.env, ini: s.ini }, 'json'),
  types: field.toggle(s.types, false, {
    help: s.typesHelp,
    when: (values) => values.to === 'json' || values.to === 'yaml',
  }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
