import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  direction: field.segmented(
    s.direction,
    { 'toml-to-json': s.tomlToJson, 'json-to-toml': s.jsonToToml },
    'toml-to-json',
  ),
  indent: field.segmented(s.indent, { '2': s.twoSpaces, '4': s.fourSpaces, min: s.minified }, '2', {
    when: (values) => values.direction === 'toml-to-json',
  }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
