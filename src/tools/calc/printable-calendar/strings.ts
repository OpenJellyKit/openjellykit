import { pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

export const s = defineStrings('calc/printable-calendar', {
  view: 'Calendar',
  oneMonth: 'One month',
  wholeYear: 'Whole year',
  year: 'Year',
  month: 'Month',
  january: 'January',
  february: 'February',
  march: 'March',
  april: 'April',
  may: 'May',
  june: 'June',
  july: 'July',
  august: 'August',
  september: 'September',
  october: 'October',
  november: 'November',
  december: 'December',
  weekStart: 'Weeks start on',
  monday: 'Monday',
  sunday: 'Sunday',
  saturday: 'Saturday',
  weekNumbers: 'Show ISO week numbers',
  orientation: 'Paper',
  landscape: 'Landscape',
  portrait: 'Portrait',

  options: 'Layout',
  events: 'Events',
  eventsLabel: 'Events, one per line',
  eventsHint:
    'Write the date first: 2026-03-14 Dentist for one day, or 03-14 Birthday for every year. Lines starting with # are skipped.',
  eventsPlaceholder: '2026-03-14 Dentist 9:30\n12-25 Christmas Day',
  loadSample: 'Load sample events',
  clearEvents: 'Clear events',
  sampleEvents:
    '01-01 New Year’s Day\n02-14 Valentine’s Day\n2026-03-14 Team offsite\n2026-03-20 Spring equinox\n2026-03-27 Rent due\n2026-04-05 Easter Sunday\n05-01 Mum’s birthday\n07-04 Barbecue at Sam’s\n2026-08-17 Holiday starts\n10-31 Halloween\n12-25 Christmas Day\n12-31 New Year’s Eve',
  preview: 'Preview',
  print: 'Print or save as PDF',
  printHint:
    'Opens your browser’s print dialog with only the calendar on the page. Choose “Save as PDF” as the printer to keep a PDF. If the paper does not turn to the orientation you chose, set it in the dialog too.',
  weekColumn: 'Wk',
  weekColumnLong: 'ISO week',
  yearTitle: (year: number) => String(year),
  monthTitle: (month: string, year: number) => `${month} ${year}`,
  eventList: 'Events this year',
  eventDate: (day: number, month: string) => `${day} ${month}`,
  moreEvents: (count: number) => `+${count} more`,
  shownEvents: (shown: number, outside: number) =>
    outside === 0
      ? `${pluralize(shown, 'event')} on this calendar.`
      : `${pluralize(shown, 'event')} on this calendar; ${pluralize(outside, 'event')} ${outside === 1 ? 'falls' : 'fall'} outside it.`,

  badLine: (line: number, text: string) => `Line ${line}: “${text}” does not start with a date.`,
  badLineDetail:
    'Start each line with the date, year first (2026-03-14) or month and day for every year (03-14), then a space and the text.',
  noSuchDay: (line: number, text: string) => `Line ${line}: ${text} is not a day in the calendar.`,
  noText: (line: number) => `Line ${line} has a date but no text after it.`,
  textTooLong: (line: number, max: number) =>
    `Line ${line} is longer than ${max} characters after the date.`,
  tooManyEvents: (max: number) => `Use at most ${max} events.`,
  badYear: 'Use a year from 1 to 9999.',
});
