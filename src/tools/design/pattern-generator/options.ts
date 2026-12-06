import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

/** The controls. Kept here, free of React, so a preset route can be checked against them. */
export const fields = {
  kind: field.select(
    s.pattern,
    {
      dots: s.dots,
      grid: s.grid,
      waves: s.waves,
      stripes: s.stripes,
      checks: s.checks,
      zigzag: s.zigzag,
    },
    'waves',
  ),
  size: field.slider(s.tileSize, 48, { min: 4, max: 400, step: 1, unit: s.px }),
  weight: field.slider(
    s.weight,
    30,
    { min: 5, max: 95, step: 1, unit: '%' },
    {
      help: s.weightHelp,
      when: (values) => values.kind !== 'checks' && values.kind !== 'zigzag',
    },
  ),
  direction: field.select(
    s.direction,
    {
      horizontal: s.horizontal,
      vertical: s.vertical,
      'diagonal-up': s.diagonalUp,
      'diagonal-down': s.diagonalDown,
    },
    'diagonal-up',
    { when: (values) => values.kind === 'stripes' },
  ),
  stagger: field.toggle(s.stagger, false, { when: (values) => values.kind === 'dots' }),
  foreground: field.color(s.foreground, '#0b7c78'),
  transparent: field.toggle(s.transparent, false),
  background: field.color(s.background, '#f1f5f4', {
    when: (values) => values.transparent !== true,
  }),
  repeat: field.slider(s.repeat, 4, { min: 1, max: 8, step: 1 }, { help: s.repeatHelp }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
