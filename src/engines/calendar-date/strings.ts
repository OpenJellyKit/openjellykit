import { defineStrings } from '@/lib/strings';

export const s = defineStrings('engines/calendar-date', {
  enterDate: 'Enter a date.',
  notADate: (text: string) => `“${text}” is not a date this tool can read.`,
  dateFormatHint: 'Write it as year, month and day, for example 2026-03-14.',
  noSuchDay: (text: string) => `“${text}” is not a day in the calendar.`,
  noSuchDayHint: (month: number, days: number) => `Month ${month} of that year has ${days} days.`,
  yearRange: (min: number, max: number) => `Use a year from ${min} to ${max}.`,
  enterDateTime: 'Enter a date, or a date and time.',
  notADateTime: (text: string) => `“${text}” is not a date and time this tool can read.`,
  dateTimeHint: 'Write it as 2026-03-14, 2026-03-14 09:30 or 2026-03-14T09:30:00+02:00.',
  noSuchTime: (text: string) => `“${text}” is not a time of day.`,
  noSuchTimeHint: 'Hours run from 00 to 23, minutes and seconds from 00 to 59.',
  noSuchOffset: (text: string) => `“${text}” is not a UTC offset.`,
  noWorkdays: 'Every day of the week is set as a weekend, so no day can count as a working day.',
  tooManyWorkdays: (max: string) => `Use at most ${max} working days.`,
});
