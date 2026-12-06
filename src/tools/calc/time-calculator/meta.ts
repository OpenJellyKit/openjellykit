import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'time-calculator',
  category: 'calc',
  title: 'Time Calculator',
  description:
    'Add or subtract hours, minutes and seconds from a time of day, or find how long it is between two times.',
  intro:
    'Two everyday clock questions in one place. Start from a time of day and add or subtract a length of time to see what the clock will read, and whether that is on the same day, the next or the one before. Or enter two times to see how long it is from one to the other, which is handy for shift lengths and timesheets.\n\nTimes can be typed in 24-hour form (17:45) or with am and pm (5:45 pm), and the length can be written as 2h 45m, 2:45 or 165 minutes. When the end time is earlier than the start, as on a night shift, it is counted into the next day.',
  keywords: [
    'add hours to time',
    'subtract minutes',
    'hours between times',
    'shift length',
    'clock calculator',
    'what time will it be',
    'time difference',
    'hours worked',
    'am pm',
    'military time',
  ],
  related: [
    'calc/duration-calculator',
    'calc/add-subtract-days',
    'calc/date-difference-calculator',
    'calc/time-zone-converter',
  ],
  howItWorks: [
    'A time of day is read as hours and minutes after midnight; am and pm are turned into the 24-hour clock first, with 12 am as midnight and 12 pm as noon.',
    'Adding or subtracting moves along the clock and counts how many times it passes midnight, which gives the day the result falls on.',
    'Between two times, an end time earlier than the start is read as the next day, so 22:00 to 06:00 is 8 hours.',
  ],
  faq: [
    {
      q: 'Does it allow for daylight saving changes?',
      a: 'No. It works on a plain clock with no date or time zone, so every day has 24 hours. On the night the clocks change, a real shift can be an hour longer or shorter than shown.',
    },
    {
      q: 'Can it measure more than 24 hours between two times?',
      a: 'No: with times alone it cannot know how many days lie between them. For longer spans, use the duration calculator or the date difference calculator.',
    },
    {
      q: 'What does a plain number mean in the length field?',
      a: 'Minutes, so 90 means an hour and a half. Write 90s or 90h for seconds or hours.',
    },
  ],
});
