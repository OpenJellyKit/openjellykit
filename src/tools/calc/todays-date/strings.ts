import { defineStrings } from '@/lib/strings';

/** Every word this tool shows. Use them as s.<key>; lint rejects text written anywhere else. */
export const s = defineStrings('calc/todays-date', {
  title: 'Today',

  longUs: (weekday: string, month: string, day: number, year: string) =>
    `${weekday}, ${month} ${day}, ${year}`,
  longUk: (weekday: string, month: string, day: number, year: string) =>
    `${weekday} ${day} ${month} ${year}`,
  numericUs: (month: string, day: string, year: string) => `${month}/${day}/${year}`,
  numericUk: (day: string, month: string, year: string) => `${day}/${month}/${year}`,

  todayIs: (date: string) => `Today is ${date}.`,
  today: 'Today',
  isoWeek: 'ISO week',
  weekOf: (weeks: number, year: number) => `of ${weeks} in ${year}`,
  dayOfYear: 'Day of the year',
  dayOf: (days: number) => `of ${days}`,
  daysLeft: 'Days left',
  daysLeftHint: (year: number) => `after today, until ${year} ends`,

  formats: 'Ways to write it',
  longUsLabel: 'Long (US)',
  longUkLabel: 'Long (UK)',
  numericUsLabel: 'Numeric (US, MM/DD/YYYY)',
  numericUkLabel: 'Numeric (UK, DD/MM/YYYY)',
  isoLabel: 'ISO 8601 (YYYY-MM-DD)',
  localLabel: 'In your language',
  localHint: 'As your browser writes dates',

  details: 'About today',
  weekdayLabel: 'Day of the week',
  isoWeekLabel: 'ISO week number',
  isoWeekDateLabel: 'ISO week date',
  dayOfYearLabel: 'Day of the year',
  ordinalLabel: 'Ordinal date',
  daysLeftLabel: 'Days left in the year',
  leapYearLabel: 'Leap year',
  yes: 'Yes',
  no: 'No',

  fromDevice:
    'This date comes from this device’s clock and time zone. If the device clock is wrong, so is this date. It changes by itself at midnight.',
  fromDeviceIn: (zone: string) =>
    `This date comes from this device’s clock, in its time zone (${zone}). If the device clock is wrong, so is this date. It changes by itself at midnight.`,
});
