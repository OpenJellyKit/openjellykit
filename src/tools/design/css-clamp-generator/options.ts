import { field, type Fields, type FieldValues } from '@/lib/fields';
import { code } from '@/lib/strings';
import { s } from './strings';

/** The form. Kept here, free of React, so a preset route can be checked against it. */
export const fields = {
  property: field.select(
    s.property,
    {
      value: s.justTheValue,
      'font-size': code`font-size`,
      'line-height': code`line-height`,
      padding: code`padding`,
      margin: code`margin`,
      gap: code`gap`,
      width: code`width`,
      'max-width': code`max-width`,
    },
    'value',
  ),
  sizeUnit: field.segmented(s.sizeUnit, { px: s.px, rem: s.rem }, 'px'),
  small: field.number(s.smallSize, 16, { min: 0, max: 100000, step: 0.125, help: s.sizeHelp }),
  large: field.number(s.largeSize, 32, { min: 0, max: 100000, step: 0.125 }),
  minViewport: field.number(s.minViewport, 360, { min: 1, max: 100000, step: 1, unit: s.px }),
  maxViewport: field.number(s.maxViewport, 1280, { min: 1, max: 100000, step: 1, unit: s.px }),
  root: field.number(s.root, 16, { min: 1, max: 1000, step: 1, unit: s.px, help: s.rootHelp }),
  output: field.segmented(s.output, { rem: s.rem, px: s.px }, 'rem'),
} satisfies Fields;

export type Inputs = FieldValues<typeof fields>;
