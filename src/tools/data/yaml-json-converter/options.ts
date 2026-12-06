import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  to: field.segmented(s.to, { json: s.json, yaml: s.yaml }, 'json'),
  indent: field.segmented(s.indent, { '2': s.twoSpaces, '4': s.fourSpaces }, '2'),
  yamlStyle: field.segmented(s.yamlStyle, { clean: s.clean, keep: s.keep }, 'clean', {
    when: (values) => values.to === 'yaml',
    help: s.yamlStyleHelp,
  }),
  sortKeys: field.toggle(s.sortKeys, false),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
