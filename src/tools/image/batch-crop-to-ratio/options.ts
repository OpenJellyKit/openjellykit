import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  ratio: field.select(
    s.ratio,
    {
      '1:1': s.square,
      '4:5': s.portrait45,
      '4:3': s.classic43,
      '3:2': s.photo32,
      '16:9': s.wide169,
      '9:16': s.story916,
      '2:3': s.portrait23,
      '3:4': s.portrait34,
      custom: s.custom,
    },
    '1:1',
  ),
  ratioWidth: field.number(s.ratioWidth, 1.91, {
    min: 0.01,
    max: 10_000,
    step: 0.01,
    help: s.ratioHelp,
    when: (v) => v.ratio === 'custom',
  }),
  ratioHeight: field.number(s.ratioHeight, 1, {
    min: 0.01,
    max: 10_000,
    step: 0.01,
    when: (v) => v.ratio === 'custom',
  }),
  focusX: field.slider(
    s.focusX,
    50,
    { min: 0, max: 100, step: 1, unit: s.percent },
    { help: s.focusXHelp },
  ),
  focusY: field.slider(
    s.focusY,
    50,
    { min: 0, max: 100, step: 1, unit: s.percent },
    { help: s.focusYHelp },
  ),
  format: field.select(
    s.saveAs,
    { same: s.sameAsOriginal, jpeg: 'JPEG', png: 'PNG', webp: s.webp },
    'same',
  ),
  quality: field.slider(
    s.quality,
    92,
    { min: 1, max: 100, step: 1 },
    { when: (v) => v.format !== 'png' },
  ),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
