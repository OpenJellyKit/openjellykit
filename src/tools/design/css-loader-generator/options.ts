import { field, type Fields, type FieldValue, type FieldValues } from '@/lib/fields';
import { s } from './strings';

type Values = Record<string, FieldValue>;
const among =
  (...styles: string[]) =>
  (values: Values) =>
    styles.includes(String(values.style));

/** The controls. Kept here, free of React, so a preset route can be checked against them. */
export const fields = {
  style: field.select(
    s.style,
    {
      ring: s.ring,
      'dual-ring': s.dualRing,
      dots: s.dots,
      bars: s.bars,
      pulse: s.pulse,
      progress: s.progress,
    },
    'ring',
  ),
  size: field.slider(
    s.size,
    48,
    { min: 16, max: 160, step: 1, unit: s.px },
    { when: (values) => values.style !== 'progress' },
  ),
  thickness: field.slider(
    s.thickness,
    5,
    { min: 1, max: 24, step: 1, unit: s.px },
    { when: among('ring', 'dual-ring', 'progress') },
  ),
  color: field.color(s.color, '#2563eb'),
  track: field.color(s.track, '#dbeafe', { when: among('ring', 'progress') }),
  speed: field.slider(
    s.speed,
    1,
    { min: 0.3, max: 3, step: 0.1, unit: s.seconds },
    { help: s.speedHelp },
  ),
  label: field.text(s.label, s.defaultLabel, { maxLength: 60, help: s.labelHelp }),
  background: field.color(s.background, '#ffffff'),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
