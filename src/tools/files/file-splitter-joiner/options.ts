import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

/** The tool's options. Kept here, free of React, so a preset route can be checked against them. */
export const fields = {
  mode: field.segmented(s.mode, { split: s.split, join: s.join }, 'split'),
  size: field.number(s.partSize, 100, {
    min: 1,
    max: 1_000_000,
    step: 1,
    when: (v) => v.mode === 'split',
  }),
  unit: field.segmented(s.unit, { kb: s.kb, mb: s.mb, gb: s.gb }, 'mb', {
    help: s.unitHelp,
    when: (v) => v.mode === 'split',
  }),
  checksum: field.toggle(s.checksum, true, {
    help: s.checksumHelp,
    when: (v) => v.mode === 'split',
  }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
