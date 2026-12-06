import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

/** The tool's options. Kept here, free of React, so a preset route can be checked against them. */
export const fields = {
  prefix: field.text(s.prefix, 'CASE-', { maxLength: 40, placeholder: s.prefixPlaceholder }),
  start: field.number(s.start, 1, { min: 0, max: 999_999_999, step: 1 }),
  digits: field.number(s.digits, 6, { min: 1, max: 12, step: 1, help: s.digitsHelp }),
  suffix: field.text(s.suffix, '', { maxLength: 40 }),
  position: field.select(
    s.position,
    {
      'bottom-right': s.bottomRight,
      'bottom-center': s.bottomCenter,
      'bottom-left': s.bottomLeft,
      'top-right': s.topRight,
      'top-center': s.topCenter,
      'top-left': s.topLeft,
    },
    'bottom-right',
  ),
  size: field.number(s.size, 10, { min: 6, max: 48, step: 1, unit: s.pt }),
  font: field.segmented(s.font, { sans: s.sans, serif: s.serif, mono: s.mono }, 'sans'),
  color: field.color(s.color, '#000000'),
  margin: field.number(s.margin, 8, { min: 0, max: 100, step: 1, unit: s.mm }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
