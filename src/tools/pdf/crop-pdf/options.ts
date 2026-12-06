import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

const isAuto = (values: Record<string, unknown>) => values.mode === 'auto';
const isAmounts = (values: Record<string, unknown>) => values.mode === 'amounts';

/** The tool's options. Kept here, free of React, so a preset route can be checked against them. */
export const fields = {
  mode: field.segmented(s.mode, { auto: s.auto, amounts: s.amounts }, 'auto'),
  unit: field.segmented(s.unit, { mm: s.mm, in: s.inches, pt: s.points }, 'mm'),
  padding: field.number(s.padding, 3, { min: 0, step: 1, when: isAuto }),
  same: field.toggle(s.same, true, { help: s.sameHelp, when: isAuto }),
  tolerance: field.slider(
    s.tolerance,
    16,
    { min: 0, max: 128, step: 1 },
    { help: s.toleranceHelp, when: isAuto },
  ),
  top: field.number(s.top, 10, { min: 0, step: 1, when: isAmounts }),
  right: field.number(s.right, 10, { min: 0, step: 1, when: isAmounts }),
  bottom: field.number(s.bottom, 10, { min: 0, step: 1, when: isAmounts }),
  left: field.number(s.left, 10, { min: 0, step: 1, when: isAmounts }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
