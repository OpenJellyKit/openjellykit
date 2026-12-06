import { field, type Fields, type FieldValue, type FieldValues } from '@/lib/fields';
import { s } from './strings';

type Values = Record<string, FieldValue>;
const cropping = (values: Values) => values.crop === true;
const byShape = (values: Values) => values.crop === true && values.cropBy === 'ratio';
const byPixels = (values: Values) => values.crop === true && values.cropBy === 'box';

/**
 * The tool's options. Kept here, free of React, so a preset route can be checked against them.
 * Each one at its default leaves its aspect of the GIF as it is: full size, no crop, every frame,
 * every color.
 */
export const fields = {
  width: field.number(s.width, 0, { min: 0, max: 4096, step: 1, unit: s.px, help: s.widthHelp }),
  height: field.number(s.height, 0, {
    min: 0,
    max: 4096,
    step: 1,
    unit: s.px,
    help: s.heightHelp,
  }),
  crop: field.toggle(s.crop, false),
  cropBy: field.segmented(s.cropBy, { ratio: s.byRatio, box: s.byBox }, 'ratio', {
    when: cropping,
  }),
  ratio: field.select(
    s.ratio,
    {
      '1:1': '1 : 1',
      '4:3': '4 : 3',
      '3:4': '3 : 4',
      '3:2': '3 : 2',
      '2:3': '2 : 3',
      '16:9': '16 : 9',
      '9:16': '9 : 16',
      '4:5': '4 : 5',
      '2:1': '2 : 1',
    },
    '1:1',
    { when: byShape },
  ),
  position: field.segmented(
    s.position,
    { center: s.middle, start: s.start, end: s.end },
    'center',
    { help: s.positionHelp, when: byShape },
  ),
  cropX: field.number(s.cropX, 0, { min: 0, max: 65_535, step: 1, unit: s.px, when: byPixels }),
  cropY: field.number(s.cropY, 0, { min: 0, max: 65_535, step: 1, unit: s.px, when: byPixels }),
  cropWidth: field.number(s.cropWidth, 0, {
    min: 0,
    max: 65_535,
    step: 1,
    unit: s.px,
    help: s.cropWidthHelp,
    when: byPixels,
  }),
  cropHeight: field.number(s.cropHeight, 0, {
    min: 0,
    max: 65_535,
    step: 1,
    unit: s.px,
    help: s.cropHeightHelp,
    when: byPixels,
  }),
  keepEvery: field.number(s.keepEvery, 1, { min: 1, max: 20, step: 1, help: s.keepEveryHelp }),
  colors: field.number(s.colors, 256, { min: 2, max: 256, step: 1, help: s.colorsHelp }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
