import { field, type Fields, type FieldValue, type FieldValues } from '@/lib/fields';
import { s } from './strings';

type Values = Record<string, FieldValue>;
const angled = (values: Values) => values.type !== 'radial';
const atLeast = (count: number) => (values: Values) => Number(values.stops) >= count;

/** The controls. Kept here, free of React, so a preset route can be checked against them. */
export const fields = {
  text: field.text(s.previewText, s.sampleWord, { maxLength: 40 }),
  type: field.segmented(s.type, { linear: s.linear, radial: s.radial, conic: s.conic }, 'linear'),
  angle: field.slider(
    s.angle,
    90,
    { min: 0, max: 360, step: 1, unit: s.deg },
    { when: angled, help: s.angleHelp },
  ),
  shape: field.segmented(s.shape, { ellipse: s.ellipse, circle: s.circle }, 'ellipse', {
    when: (values) => values.type === 'radial',
  }),
  stops: field.segmented(s.stops, { '2': s.two, '3': s.three, '4': s.four }, '3'),
  color1: field.color(s.color1, '#7c3aed'),
  color2: field.color(s.color2, '#db2777'),
  color3: field.color(s.color3, '#f59e0b', { when: atLeast(3) }),
  color4: field.color(s.color4, '#10b981', { when: atLeast(4) }),
  hard: field.toggle(s.hard, false, { help: s.hardHelp }),
  fallback: field.color(s.fallback, '#7c3aed', { help: s.fallbackHelp }),
  fontSize: field.slider(s.fontSize, 88, { min: 16, max: 180, step: 1, unit: s.px }),
  weight: field.select(
    s.weight,
    { '400': s.regular, '600': s.semibold, '700': s.bold, '900': s.heavy },
    '900',
  ),
  background: field.color(s.background, '#ffffff'),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
