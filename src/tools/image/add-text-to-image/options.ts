import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

const onImage = (v: Record<string, unknown>) => v.layout === 'overlay';
const inBar = (v: Record<string, unknown>) => v.layout !== 'overlay';

export const fields = {
  layout: field.segmented(
    s.layout,
    { overlay: s.onImage, above: s.barAbove, below: s.barBelow },
    'overlay',
  ),
  text: field.text(s.text, s.defaultText, {
    multiline: true,
    maxLength: 2000,
    placeholder: s.textPlaceholder,
  }),
  font: field.select(
    s.font,
    {
      sans: s.sans,
      serif: s.serif,
      mono: s.mono,
      display: s.display,
      handwriting: s.handwriting,
    },
    'sans',
  ),
  bold: field.toggle(s.bold, true),
  italic: field.toggle(s.italic, false),
  size: field.slider(
    s.size,
    8,
    { min: 1, max: 40, step: 0.5, unit: s.percent },
    { help: s.sizeHelp },
  ),
  align: field.segmented(s.align, { left: s.left, center: s.center, right: s.right }, 'center'),
  color: field.color(s.color, '#ffffff'),
  x: field.slider(
    s.across,
    50,
    { min: 0, max: 100, step: 1, unit: s.percent },
    { help: s.acrossHelp, when: onImage },
  ),
  y: field.slider(
    s.down,
    90,
    { min: 0, max: 100, step: 1, unit: s.percent },
    { help: s.downHelp, when: onImage },
  ),
  margin: field.slider(
    s.margin,
    4,
    { min: 0, max: 25, step: 0.5, unit: s.percent },
    { help: s.marginHelp, when: onImage },
  ),
  barColor: field.color(s.barColor, '#111111', { when: inBar }),
  padding: field.slider(
    s.padding,
    4,
    { min: 0, max: 20, step: 0.5, unit: s.percent },
    { help: s.paddingHelp, when: inBar },
  ),
  outline: field.slider(
    s.outline,
    8,
    { min: 0, max: 25, step: 1, unit: s.percent },
    { help: s.outlineHelp },
  ),
  outlineColor: field.color(s.outlineColor, '#000000', { when: (v) => Number(v.outline) > 0 }),
  shadow: field.toggle(s.shadow, false),
  shadowColor: field.color(s.shadowColor, '#000000', { when: (v) => v.shadow === true }),
  opacity: field.slider(s.opacity, 100, { min: 5, max: 100, step: 1, unit: s.percent }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
