import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  samples: field.toggle(s.samples, false, { help: s.samplesHelp }),
  required: field.toggle(s.required, true),
  noExtra: field.toggle(s.noExtra, false),
  formats: field.toggle(s.formats, true, { help: s.formatsHelp }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
