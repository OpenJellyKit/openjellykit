import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

/** The pen. Color and thickness apply to the whole signature, so they can change after drawing. */
export const fields = {
  ink: field.segmented(s.ink, { blue: s.darkBlue, black: s.black, other: s.otherColor }, 'blue'),
  color: field.color(s.customColor, '#7a1c1c', { when: (values) => values.ink === 'other' }),
  thickness: field.slider(s.thickness, 4, { min: 1, max: 10, step: 1 }),
  vary: field.toggle(s.vary, true, { help: s.varyHelp }),
  pngHeight: field.select(
    s.pngHeight,
    {
      '100': s.pixelsHigh(100),
      '200': s.pixelsHigh(200),
      '400': s.pixelsHigh(400),
      '800': s.pixelsHigh(800),
    },
    '200',
  ),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
