import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

/** The tool's options. Kept here, free of React, so a preset route can be checked against them. */
export const fields = {
  dpi: field.select(
    s.resolution,
    { '100': s.dpi100, '150': s.dpi150, '200': s.dpi200, '300': s.dpi300 },
    '150',
  ),
  quality: field.slider(
    s.quality,
    80,
    { min: 30, max: 100, step: 1, unit: '%' },
    { help: s.qualityHelp },
  ),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
