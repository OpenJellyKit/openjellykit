import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'printable-calendar',
  category: 'calc',
  title: 'Printable Calendar Maker',
  description:
    'Make a monthly or yearly calendar with your own events, week numbers and week start, then print it or save it as a PDF.',
  intro:
    'Choose a month or a whole year, the day your weeks start on, and whether to show ISO week numbers. Add events as plain lines (a date, then the text) and they are written into their days: one-off appointments with a year, or birthdays and holidays that come back every year without one.\n\nThe preview shows exactly what will print. The print button opens your browser’s own print dialog with only the calendar on the page, in landscape or portrait, so you can print it or save it as a PDF. Month and weekday names follow your browser’s language. Your events stay in this tab: they are not saved or put in the page address.',
  keywords: [
    'calendar template',
    'monthly planner',
    'year planner',
    'wall calendar',
    'calendar pdf',
    'blank calendar',
    'calendar with week numbers',
    'calendar 2027',
    'month view',
    'print calendar',
  ],
  related: [
    'calc/day-of-week-finder',
    'calc/week-number',
    'calc/working-days-calculator',
    'calc/date-difference-calculator',
    'calc/event-countdown',
  ],
  howItWorks: [
    'Each month is laid out from the week holding its first day to the week holding its last, so it spans four to six rows depending on the month and the day weeks start on.',
    'Week numbers follow ISO 8601 and are taken from the Monday in each row, so with Sunday or Saturday starts they still match the ISO week that row mostly covers.',
    'Printing uses a print stylesheet: the browser prints a copy of the calendar placed on its own, and the rest of the page is hidden. Nothing is uploaded or generated on a server.',
  ],
  faq: [
    {
      q: 'How do I write events?',
      a: 'One per line, date first. 2026-03-14 Dentist puts an event on that one day; 03-14 Birthday puts it on 14 March in every year. Lines that start with # are ignored, so you can keep notes in the list.',
    },
    {
      q: 'How do I get a PDF?',
      a: 'Press “Print or save as PDF” and choose “Save as PDF” (or a PDF printer) as the destination in the dialog that opens. The PDF holds only the calendar.',
    },
    {
      q: 'Why does my printout not turn to landscape?',
      a: 'The calendar asks the browser for the orientation you chose, but some browsers, including Safari, ignore that request. Set the orientation in the print dialog as well.',
    },
    {
      q: 'Is there a limit on events?',
      a: 'Up to 500 events of up to 80 characters each. In the month view a day shows three events and then “+n more”, because a printed box only holds so much; the year view lists every event under the months.',
    },
  ],
  limits: { maxTextBytes: 64 * 1024 },
});
