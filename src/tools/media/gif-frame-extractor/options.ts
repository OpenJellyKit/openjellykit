import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

const inRange = (values: Record<string, unknown>) => values.range === 'range';

/** The tool's options. Kept here, free of React, so a preset route can be checked against them. */
export const fields = {
  range: field.segmented(s.frames, { all: s.allFrames, range: s.someFrames }, 'all'),
  from: field.number(s.from, 1, { min: 1, max: 5000, step: 1, when: inRange }),
  to: field.number(s.to, 10, { min: 1, max: 5000, step: 1, help: s.toHelp, when: inRange }),
  picture: field.segmented(s.picture, { full: s.pictureFull, raw: s.pictureRaw }, 'full', {
    help: s.pictureHelp,
  }),
  timing: field.toggle(s.timing, true),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
