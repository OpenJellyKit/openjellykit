import { defineStrings } from '@/lib/strings';

export const s = defineStrings('engines/pdf-text-overlay', {
  unknownToken: (token: string) => `“{${token}}” is not a placeholder this tool knows.`,
  knownTokens: (list: string) => `Use one of ${list}. Write {{ or }} for a literal brace.`,
  enterDate: 'Enter a date.',
  notADate: (text: string) => `“${text}” is not a date.`,
  dateHelp: 'Write it as year-month-day, such as 2026-03-31.',
  noSuchDay: (text: string) => `${text} does not exist in the calendar.`,
  tooManyCopies: (count: number) =>
    `Tiling would draw ${count.toLocaleString('en')} copies on one page, more than this tool draws.`,
  tooManyCopiesHelp: 'Make the text larger or the gap between copies wider.',
  cannotDraw: (characters: string) => `The standard PDF font cannot draw ${characters}.`,
  cannotDrawHelp: 'This browser could not draw the text as an image either.',
  badSize: 'The text size must be a positive number.',
  badColor: (value: string) => `“${value}” is not a color written as #rrggbb.`,
  month: (index: number) =>
    [
      'January',
      'February',
      'March',
      'April',
      'May',
      'June',
      'July',
      'August',
      'September',
      'October',
      'November',
      'December',
    ][index] ?? '',
  monthShort: (index: number) =>
    ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][index] ??
    '',
  longDate: (day: number, month: string, year: number) => `${day} ${month} ${year}`,
  longDateUs: (day: number, month: string, year: number) => `${month} ${day}, ${year}`,
});
