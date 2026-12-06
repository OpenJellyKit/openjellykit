import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  threshold: field.slider(
    s.threshold,
    128,
    { min: 0, max: 255, step: 1 },
    { help: s.thresholdHelp },
  ),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
