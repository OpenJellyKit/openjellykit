import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

/** The tool's options. Kept here, free of React, so a preset route can be checked against them. */
export const fields = {
  sample: field.segmented(
    s.sampleSize,
    { '1': s.onePixel, '3': s.average3, '5': s.average5 },
    '1',
    { help: s.sampleHelp },
  ),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
