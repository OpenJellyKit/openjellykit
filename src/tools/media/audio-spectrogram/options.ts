import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  windowSize: field.select(
    s.windowSize,
    {
      '512': s.samples('512'),
      '1024': s.samples('1,024'),
      '2048': s.samples('2,048'),
      '4096': s.samples('4,096'),
      '8192': s.samples('8,192'),
    },
    '2048',
    { help: s.windowHelp },
  ),
  scale: field.segmented(s.scale, { log: s.logScale, linear: s.linearScale }, 'log'),
  colorMap: field.select(
    s.colorMap,
    { ember: s.ember, ocean: s.ocean, gray: s.gray, paper: s.paper },
    'ember',
  ),
  range: field.slider(
    s.range,
    90,
    { min: 40, max: 140, step: 5, unit: s.db },
    { help: s.rangeHelp },
  ),
  upper: field.select(
    s.upper,
    {
      full: s.upperFull,
      '20000': s.khz(20),
      '12000': s.khz(12),
      '8000': s.khz(8),
      '4000': s.khz(4),
    },
    'full',
  ),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
