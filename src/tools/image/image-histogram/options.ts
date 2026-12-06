import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  scale: field.segmented(s.scale, { linear: s.linear, log: s.logarithmic }, 'linear', {
    help: s.scaleHelp,
  }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
