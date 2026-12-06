import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

/** The tool's options. Kept here, free of React, so a preset route can be checked against them. */
export const fields = {
  format: field.segmented(s.format, { png: 'PNG', jpeg: 'JPEG' }, 'png'),
  quality: field.slider(
    s.quality,
    90,
    { min: 1, max: 100, step: 1, unit: '%' },
    { help: s.qualityHelp, when: (values) => values.format === 'jpeg' },
  ),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
