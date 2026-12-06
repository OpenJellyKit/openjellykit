import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  cell: field.slider(
    s.dotSize,
    10,
    { min: 3, max: 60, step: 1, unit: s.px },
    { help: s.dotSizeHelp },
  ),
  angle: field.slider(s.angle, 45, { min: 0, max: 90, step: 1, unit: '°' }),
  ink: field.color(s.ink, '#000000'),
  transparent: field.toggle(s.transparent, false),
  paper: field.color(s.paper, '#ffffff', { when: (values) => values.transparent !== true }),
  format: field.segmented(s.format, { png: s.png, svg: s.svg }, 'png'),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
