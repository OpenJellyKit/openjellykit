import { field, type Fields, type FieldValues } from '@/lib/fields';
import { MAX_LENGTH } from './evaluate';
import { s } from './strings';

/** The form. Kept here, free of React, so a preset route can be checked against it. */
export const fields = {
  expression: field.text(s.expression, s.sample, {
    mono: true,
    maxLength: MAX_LENGTH,
    help: s.expressionHelp,
  }),
  angle: field.segmented(s.angle, { deg: s.degrees, rad: s.radians }, 'deg'),
  a: field.number(s.registerA, 0),
  b: field.number(s.registerB, 0),
  c: field.number(s.registerC, 0),
  m: field.number(s.registerM, 0, { help: s.memoryHelp }),
} satisfies Fields;

export type Inputs = FieldValues<typeof fields>;
