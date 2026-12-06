import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

const side = { min: 0, max: 16384, step: 2, unit: s.pixels };

export const fields = {
  ratio: field.segmented(
    s.ratio,
    {
      '16:9': s.r16x9,
      '9:16': s.r9x16,
      '1:1': s.r1x1,
      '4:5': s.r4x5,
      '4:3': s.r4x3,
      free: s.free,
    },
    '1:1',
    { help: s.ratioHelp },
  ),
  x: field.number(s.x, 0, side),
  y: field.number(s.y, 0, side),
  width: field.number(s.width, 0, side),
  height: field.number(s.height, 0, { ...side, help: s.rectHelp }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
