import { defineStrings } from '@/lib/strings';

export const s = defineStrings('engines/ink-strokes', {
  badPoint: (position: number) =>
    `Point ${position} of the stroke has a position, time or pressure that is not a finite number.`,
  badSize: 'The pen size must be a positive number.',
  badSetting: (name: string) =>
    `The stroke setting “${name}” must be a finite number of zero or more.`,
});
