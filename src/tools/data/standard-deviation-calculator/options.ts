import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  data: field.text(s.data, '2, 4, 4, 4, 5, 5, 7, 9', {
    multiline: true,
    mono: true,
    maxLength: 2_000_000,
    placeholder: s.dataPlaceholder,
    help: s.dataHelp,
  }),
  kind: field.segmented(s.kind, { sample: s.sample, population: s.population }, 'sample', {
    help: s.kindHelp,
  }),
} satisfies Fields;

export type DeviationInputs = FieldValues<typeof fields>;
