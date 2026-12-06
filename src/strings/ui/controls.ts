import { defineStrings } from '@/lib/strings';

/** The words of the form controls in src/ui/controls.tsx. */
export const s = defineStrings('ui/controls', {
  rangeBetween: (min: number, max: number) => `Enter a value between ${min} and ${max}.`,
  rangeAtLeast: (min: number) => `Enter a value of ${min} or more.`,
  rangeAtMost: (max: number) => `Enter a value of ${max} or less.`,
  notANumber: 'Enter a number.',
  // Without the field's name: the button follows its field, and a name that repeats
  // the label would make the label name two controls.
  toggleSign: 'Switch between positive and negative',
  colorPicker: (label: string) => `${label} picker`,
});
