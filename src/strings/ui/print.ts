import { defineStrings } from '@/lib/strings';

/** The words that only a printed page shows, in src/ui/PrintSheet.tsx. */
export const s = defineStrings('ui/print', {
  inputs: 'Inputs',
  workedOut: (tool: string, date: string) => `Worked out with ${tool} on ${date}`,
  workedOutOn: (date: string) => `Worked out on ${date}`,
});
