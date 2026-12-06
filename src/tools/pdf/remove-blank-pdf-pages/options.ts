import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

/** The tool's options. Kept here, free of React, so a preset route can be checked against them. */
export const fields = {
  threshold: field.slider(
    s.threshold,
    // A short word drawn at RENDER_SIDE marks about 0.014 % of an A4 page; dust specks less.
    0.01,
    { min: 0, max: 1, step: 0.01, unit: s.percent },
    { help: s.thresholdHelp },
  ),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
