import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

/** The tool's options. Kept here, free of React, so a preset route can be checked against them. */
export const fields = {
  style: field.select(
    s.style,
    { invert: s.invert, dark: s.dark, warm: s.warm, custom: s.custom },
    'dark',
    { help: s.styleHelp },
  ),
  paper: field.color(s.paper, '#101418', { when: (values) => values.style === 'custom' }),
  ink: field.color(s.ink, '#d8e0e8', { when: (values) => values.style === 'custom' }),
  dpi: field.select(s.resolution, { '100': s.dpi100, '150': s.dpi150, '200': s.dpi200 }, '150'),
  quality: field.slider(s.quality, 85, { min: 40, max: 100, step: 1, unit: '%' }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
