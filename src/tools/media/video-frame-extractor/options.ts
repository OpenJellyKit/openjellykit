import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

const many = (values: Record<string, unknown>) => values.mode !== 'single';

/** The tool's options. Kept here, free of React, so a preset route can be checked against them. */
export const fields = {
  mode: field.segmented(
    s.mode,
    { single: s.modeSingle, interval: s.modeInterval, count: s.modeCount },
    'single',
  ),
  time: field.number(s.time, 0, {
    min: 0,
    max: 86_400,
    step: 0.001,
    unit: s.seconds,
    when: (values) => values.mode === 'single',
  }),
  every: field.number(s.every, 1, {
    min: 0.04,
    max: 3600,
    step: 0.1,
    unit: s.seconds,
    when: (values) => values.mode === 'interval',
  }),
  count: field.number(s.count, 10, {
    min: 2,
    max: 300,
    step: 1,
    when: (values) => values.mode === 'count',
  }),
  start: field.number(s.start, 0, { min: 0, max: 86_400, step: 0.1, unit: s.seconds, when: many }),
  end: field.number(s.end, 0, {
    min: 0,
    max: 86_400,
    step: 0.1,
    unit: s.seconds,
    help: s.endHelp,
    when: many,
  }),
  format: field.segmented(s.format, { png: 'PNG', jpeg: 'JPEG', webp: s.webp }, 'png'),
  quality: field.slider(
    s.quality,
    90,
    { min: 1, max: 100, step: 1 },
    { when: (values) => values.format !== 'png' },
  ),
  scale: field.segmented(
    s.scale,
    { '1': s.scaleFull, '0.5': s.scaleHalf, '0.25': s.scaleQuarter },
    '1',
  ),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
