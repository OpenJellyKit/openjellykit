import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

const percent = { min: 0, max: 100, step: 1, unit: '%' };
const from = (n: number) => ({
  when: (values: Record<string, unknown>) => Number(values.count) >= n,
});

/** The controls. Kept here, free of React, so a preset route can be checked against them. */
export const fields = {
  size: field.select(
    s.size,
    {
      hd: s.hd,
      qhd: s.qhd,
      uhd: s.uhd,
      square: s.square,
      portrait: s.portrait,
      social: s.social,
    },
    'hd',
  ),
  background: field.color(s.background, '#fdf6ec'),
  count: field.segmented(s.count, { '2': '2', '3': '3', '4': '4', '5': '5' }, '4'),
  spread: field.slider(
    s.spread,
    70,
    { min: 20, max: 150, step: 1, unit: '%' },
    { help: s.spreadHelp },
  ),
  color1: field.color(s.color(1), '#ff8a7a'),
  x1: field.slider(s.across(1), 12, percent),
  y1: field.slider(s.down(1), 18, percent),
  color2: field.color(s.color(2), '#7f5af0'),
  x2: field.slider(s.across(2), 88, percent),
  y2: field.slider(s.down(2), 12, percent),
  color3: field.color(s.color(3), '#2cb1bc', from(3)),
  x3: field.slider(s.across(3), 18, percent, from(3)),
  y3: field.slider(s.down(3), 88, percent, from(3)),
  color4: field.color(s.color(4), '#ffd166', from(4)),
  x4: field.slider(s.across(4), 82, percent, from(4)),
  y4: field.slider(s.down(4), 82, percent, from(4)),
  color5: field.color(s.color(5), '#ef476f', from(5)),
  x5: field.slider(s.across(5), 50, percent, from(5)),
  y5: field.slider(s.down(5), 50, percent, from(5)),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
