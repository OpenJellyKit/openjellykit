import { defineStrings } from '@/lib/strings';

export const s = defineStrings('engines/line-diff', {
  tooSlow: 'These texts are too different to compare in reasonable time.',
  tooSlowDetail:
    'Compare shorter sections, or check that the two texts are versions of the same thing.',
});
