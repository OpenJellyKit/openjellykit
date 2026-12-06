import { defineStrings } from '@/lib/strings';

/** The words of a result written out as plain text, in src/lib/summary.ts. */
export const s = defineStrings('lib/summary', {
  yes: 'Yes',
  no: 'No',
  inputs: 'Inputs',
  pair: (label: string, value: string) => `${label}: ${value}`,
  pairWithHint: (label: string, value: string, hint: string) => `${label}: ${value} (${hint})`,
  withUnit: (value: string, unit: string) => `${value} ${unit}`,
});
