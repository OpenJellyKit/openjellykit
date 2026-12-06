import { defineStrings } from '@/lib/strings';

export const s = defineStrings('engines/time-zones', {
  enterADate: 'Enter a date.',
  dateShape: 'Write the date as year-month-day, for example 2026-07-01.',
  notADate: (text: string) => `“${text}” is not a date.`,
  noSuchDay: (text: string) => `${text} is not a day in the calendar.`,
  yearRange: 'Use a year from 1000 to 9999.',
  enterATime: 'Enter a time.',
  timeShape: 'Write the time as hours and minutes on a 24-hour clock, for example 14:30.',
  notATime: (text: string) => `“${text}” is not a time of day.`,
  unknownZone: (zone: string) => `“${zone}” is not a time zone this browser knows.`,
  outOfRange: 'That moment is outside the range of dates this browser can work with.',
  zoneHint: 'Use an IANA name such as Europe/Paris or America/New_York.',
});
