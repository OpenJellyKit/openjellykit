import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

/** The form. Kept here, free of React, so a preset route can be checked against it. */
export const fields = {
  mode: field.segmented(s.mode, { size: s.modeSize, pixels: s.modePixels, dpi: s.modeDpi }, 'size'),
  pixelWidth: field.number(s.pixelWidth, 4000, {
    min: 0,
    step: 1,
    unit: s.pixelsUnit,
    when: (values) => values.mode !== 'pixels',
  }),
  pixelHeight: field.number(s.pixelHeight, 3000, {
    min: 0,
    step: 1,
    unit: s.pixelsUnit,
    when: (values) => values.mode !== 'pixels',
  }),
  dpi: field.number(s.dpi, 300, {
    min: 1,
    step: 1,
    unit: s.dpiUnit,
    help: s.dpiHelp,
    when: (values) => values.mode !== 'dpi',
  }),
  printWidth: field.number(s.printWidth, 8, {
    min: 0,
    step: 0.1,
    when: (values) => values.mode !== 'size',
  }),
  printHeight: field.number(s.printHeight, 10, {
    min: 0,
    step: 0.1,
    when: (values) => values.mode !== 'size',
  }),
  unit: field.segmented(s.printUnit, { in: s.inches, cm: s.centimetres }, 'in', {
    when: (values) => values.mode !== 'size',
  }),
} satisfies Fields;

export type Inputs = FieldValues<typeof fields>;
