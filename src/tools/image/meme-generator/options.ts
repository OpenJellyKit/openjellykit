import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

const box = { multiline: true, maxLength: 500 } as const;

export const fields = {
  top: field.text(s.top, s.defaultTop, box),
  bottom: field.text(s.bottom, s.defaultBottom, box),
  middle: field.text(s.middle, '', { ...box, help: s.middleHelp }),
  font: field.select(
    s.font,
    {
      display: s.display,
      sans: s.sans,
      serif: s.serif,
      mono: s.mono,
      handwriting: s.handwriting,
    },
    'display',
  ),
  uppercase: field.toggle(s.uppercase, true),
  color: field.color(s.color, '#ffffff'),
  outline: field.slider(
    s.outline,
    8,
    { min: 0, max: 25, step: 1, unit: s.percent },
    { help: s.outlineHelp },
  ),
  outlineColor: field.color(s.outlineColor, '#000000', { when: (v) => Number(v.outline) > 0 }),
  maxSize: field.slider(
    s.maxSize,
    12,
    { min: 3, max: 30, step: 0.5, unit: s.percent },
    { help: s.maxSizeHelp },
  ),
  boxHeight: field.slider(
    s.boxHeight,
    25,
    { min: 10, max: 45, step: 1, unit: s.percent },
    { help: s.boxHeightHelp },
  ),
  margin: field.slider(
    s.margin,
    3,
    { min: 0, max: 15, step: 0.5, unit: s.percent },
    { help: s.marginHelp },
  ),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
