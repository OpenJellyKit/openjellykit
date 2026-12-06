import { defineStrings } from '@/lib/strings';

export const s = defineStrings('engines/time-span', {
  enterDuration: 'Enter a duration.',
  notADuration: (text: string) => `“${text}” is not a duration this tool can read.`,
  durationHint: 'Write it as 1h 30m, 90 min, 1:30:00 or PT1H30M.',
  unknownUnit: (unit: string) => `“${unit}” is not a unit of time this tool knows.`,
  unknownUnitHint: 'Use w, d, h, m, s or ms, or the words week, day, hour, minute, second.',
  clockPart: (text: string) => `“${text}” has minutes or seconds of 60 or more.`,
  clockPartHint: 'In 1:30:00 the minutes and seconds run from 00 to 59.',
  calendarUnits:
    'Years and months have no fixed length, so they cannot be part of a duration here.',
  calendarUnitsHint: 'Use weeks, days, hours, minutes and seconds.',
  tooLong: 'That duration is longer than this tool can add up (about 31,000 years).',
  enterTime: 'Enter a time of day.',
  notATime: (text: string) => `“${text}” is not a time of day this tool can read.`,
  timeHint: 'Write it as 14:30, 14:30:15, 2:30 pm or 2pm.',
});
