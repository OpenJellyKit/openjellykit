import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

/** The controls. Kept here, free of React, so a preset route can be checked against them. */
export const fields = {
  kind: field.select(
    s.pattern,
    { dots: s.dots, stripes: s.stripes, checks: s.checks, grid: s.grid, zigzag: s.zigzag },
    'dots',
  ),
  size: field.slider(s.tileSize, 24, { min: 4, max: 200, step: 1, unit: s.px }),
  weight: field.slider(
    s.weight,
    40,
    { min: 5, max: 95, step: 1, unit: '%' },
    {
      help: s.weightHelp,
      when: (values) =>
        values.kind === 'dots' || values.kind === 'stripes' || values.kind === 'grid',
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
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
