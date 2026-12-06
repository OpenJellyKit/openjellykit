import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  style: field.segmented(s.style, { bars: s.bars, rounded: s.rounded, solid: s.solid }, 'rounded'),
  width: field.number(s.width, 1200, { min: 100, max: 4000, step: 10, unit: s.px }),
  height: field.number(s.height, 240, { min: 20, max: 1000, step: 10, unit: s.px }),
  barWidth: field.number(s.barWidth, 4, {
    min: 1,
    max: 50,
    step: 1,
    unit: s.px,
    when: (v) => v.style !== 'solid',
  }),
  gap: field.number(s.gap, 2, {
    min: 0,
    max: 50,
    step: 1,
    unit: s.px,
    when: (v) => v.style !== 'solid',
  }),
  color: field.color(s.color, '#0b7c78'),
  transparent: field.toggle(s.transparent, true),
  background: field.color(s.background, '#ffffff', { when: (v) => !v.transparent }),
  channel: field.segmented(s.channel, { mix: s.mix, left: s.left, right: s.right }, 'mix'),
  fit: field.toggle(s.fit, true, { help: s.fitHelp }),
  format: field.segmented(s.format, { png: s.png, svg: s.svg }, 'png'),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
