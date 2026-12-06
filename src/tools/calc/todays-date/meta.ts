import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'todays-date',
  category: 'calc',
  title: 'Today’s Date, Week Number and Day of Year',
  description:
    'Today’s date from your device clock in US, UK and ISO forms, with the weekday, ISO week number, day of the year and days left, each ready to copy.',
  intro:
    'Open the page and today’s date is already there, written out in full the US way (Saturday, December 5, 2026) and the UK way (Saturday 5 December 2026), in numbers as MM/DD/YYYY, DD/MM/YYYY and the ISO 8601 form YYYY-MM-DD, and in your own browser’s language. Each one has a copy button, so you can paste the date into a form, a file name or a letter without typing it.\n\nAlongside it are the day of the week, the ISO week number, the day of the year, the days left until the year ends and whether this is a leap year. Leave the page open and it moves on to the new date by itself at midnight.',
  keywords: [
    'what is today',
    'what day is it',
    'current date',
    'date today',
    'todays date',
    'what is the date',
    'week number today',
    'day number',
    'days left in the year',
    'iso date',
    'mm/dd/yyyy',
    'dd/mm/yyyy',
  ],
  related: [
    'calc/week-number',
    'calc/day-of-week-finder',
    'calc/date-difference-calculator',
    'calc/add-subtract-days',
    'calc/date-format-converter',
    'calc/world-clock',
  ],
  howItWorks: [
    'The date is read from your device’s clock in the time zone your device is set to. Nothing is fetched from a server, so it is right as long as your clock is.',
    'Week numbers follow ISO 8601: weeks start on Monday, and week 1 is the week that holds the year’s first Thursday. A few days at the turn of the year can therefore belong to the neighbouring year’s weeks.',
    'Days left counts the whole days after today up to and including 31 December, so it reads 0 on New Year’s Eve.',
    'The page checks the clock every half minute and when you come back to its tab, and turns over to the new date at midnight on its own.',
  ],
  faq: [
    {
      q: 'Why might the date here differ from someone else’s?',
      a: 'The date depends on where you are. Near midnight it is already tomorrow in some time zones and still yesterday in others. This page shows the date for the time zone your device is set to, which it names under the dates.',
    },
    {
      q: 'Which week number is shown?',
      a: 'The ISO 8601 week, used across Europe and in most business calendars: weeks run Monday to Sunday and a year has 52 or 53 of them. Some US calendars count weeks from Sunday and from 1 January instead, which can give a number one higher or lower.',
    },
    {
      q: 'What is the difference between 12/05/2026 and 05/12/2026?',
      a: 'Order. The US writes the month first (MM/DD/YYYY) and the UK and most of the world write the day first (DD/MM/YYYY). The ISO form, 2026-12-05, puts the year first and cannot be misread, which is why it is the safest choice in file names and data.',
    },
    {
      q: 'The date shown is wrong. Why?',
      a: 'It is taken from your device, so check its clock and its time zone setting. If you have just travelled or changed the setting, the page picks up the change within half a minute.',
    },
  ],
});
