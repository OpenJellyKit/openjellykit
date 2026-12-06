import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'age-calculator',
  category: 'calc',
  title: 'Age Calculator',
  description:
    'Work out an exact age in years, months and days from a date of birth, with the days to the next birthday.',
  intro:
    'Enter a date of birth to see the exact age today: whole years, then the months and days since the last birthday. You also get the total number of days, weeks and months lived, the weekday of birth, and how many days remain until the next birthday.\n\nTo find an age on some other day, such as the start of a school year or the date on a form, fill in “Age on”. The date of birth stays on this device; the form is kept only in the page address, so a copied link carries it.',
  keywords: [
    'how old am i',
    'birthday calculator',
    'date of birth',
    'age in days',
    'age in months',
    'next birthday',
    'days until birthday',
    'years old',
    'born on',
  ],
  related: [
    'calc/date-difference-calculator',
    'calc/add-subtract-days',
    'calc/week-number',
    'calc/working-days-calculator',
  ],
  howItWorks: [
    'The age is the number of whole years since the date of birth, then the whole months since the last birthday, then the days left over.',
    'Dates are whole calendar days, so the result does not depend on the time of birth or on your time zone. “Today” is the date on your device.',
    'The next birthday is the same day and month in the coming year; its countdown is in calendar days.',
  ],
  faq: [
    {
      q: 'When does someone born on 29 February have a birthday?',
      a: 'In years without a 29 February this tool counts the birthday on 28 February. Rules differ between countries for legal purposes, some using 1 March instead, so check the rule that applies to you when it matters.',
    },
    {
      q: 'Why is the number of hours marked “about”?',
      a: 'It counts every day as 24 hours from midnight to midnight. The real figure depends on the time of birth and on daylight saving changes along the way.',
    },
    {
      q: 'Is my date of birth sent anywhere?',
      a: 'No. The calculation runs in your browser and nothing is uploaded. The two dates are kept in the page address so that a link reopens the same result; clear them before sharing a link if you prefer.',
    },
    {
      q: 'Can I find an age on a date other than today?',
      a: 'Yes. Enter a date in the “Age on” field to see the exact age on that day, in the past or the future: for an application deadline, a school cut-off date or a retirement date. Leave it empty to use today’s date on your device.',
    },
  ],
});
