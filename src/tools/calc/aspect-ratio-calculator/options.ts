import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

/** The form. Kept here, free of React, so a preset route can be checked against it. */
export const fields = {
  width: field.number(s.width, 1920, { min: 0 }),
  height: field.number(s.height, 1080, { min: 0 }),
  side: field.segmented(s.scaleSide, { width: s.byWidth, height: s.byHeight }, 'width'),
  targetWidth: field.number(s.targetWidth, 1280, {
    min: 0,
    help: s.targetHelp,
    when: (values) => values.side === 'width',
  }),
  targetHeight: field.number(s.targetHeight, 720, {
    min: 0,
    help: s.targetHelp,
    when: (values) => values.side === 'height',
  }),
} satisfies Fields;

export type Inputs = FieldValues<typeof fields>;
