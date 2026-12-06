import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  radius: field.slider(
    s.width,
    10,
    { min: 1, max: 40, step: 1, unit: s.px },
    { help: s.widthHelp },
  ),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
