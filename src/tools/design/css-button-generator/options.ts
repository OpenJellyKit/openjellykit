import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

/** The controls. Kept here, free of React, so a preset route can be checked against them. */
export const fields = {
  label: field.text(s.label, s.sampleLabel, { maxLength: 40 }),
  style: field.segmented(
    s.style,
    { solid: s.solid, outline: s.outline, soft: s.soft, brutal: s.brutal },
    'solid',
  ),
  color: field.color(s.color, '#0b7c78'),
  autoText: field.toggle(s.autoText, true),
  textColor: field.color(s.textColor, '#ffffff', {
    when: (values) => values.autoText === false,
  }),
  radius: field.slider(s.radius, 8, { min: 0, max: 40, step: 1, unit: s.px }),
  padX: field.slider(s.padX, 20, { min: 4, max: 48, step: 1, unit: s.px }),
  padY: field.slider(s.padY, 10, { min: 2, max: 32, step: 1, unit: s.px }),
  fontSize: field.slider(s.fontSize, 16, { min: 12, max: 28, step: 1, unit: s.px }),
  weight: field.select(
    s.weight,
    { '400': s.regular, '500': s.medium, '600': s.semibold, '700': s.bold },
    '600',
  ),
  borderWidth: field.slider(
    s.borderWidth,
    2,
    { min: 1, max: 6, step: 1, unit: s.px },
    { when: (values) => values.style === 'outline' || values.style === 'brutal' },
  ),
  page: field.color(s.page, '#ffffff'),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
