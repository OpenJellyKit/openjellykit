import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'working-days-calculator',
  category: 'calc',
  title: 'Working Days Calculator',
  description:
    'Count the working days between two dates, leaving out weekends, public holidays and your own days off.',
  intro:
    'Enter a start and an end date to count the days that are worked between them. Weekends are left out, and so are the public holidays of the United States, England and Wales, Germany or France if you choose one, plus any dates you add yourself, such as office closures or leave.\n\nThe holiday lists are worked out from each country’s rules, so they cover any year. To adjust one, copy it into your own list with the button, then delete or add lines. Every holiday in the period is listed with the effect it had on the count.',
  keywords: [
    'business days',
    'workdays',
    'networkdays',
    'weekdays between dates',
    'bank holidays',
    'public holidays',
    'federal holidays',
    'excluding weekends',
    'net working days',
    'days off',
  ],
  related: [
    'calc/date-difference-calculator',
    'calc/add-subtract-days',
    'calc/week-number',
    'calc/age-calculator',
  ],
  howItWorks: [
    'Every day from the start date to the end date is counted (the end date only when “Count the end date” is on), then weekend days are taken out.',
    'Public holidays come from rules: fixed dates, days such as the last Monday in May, and dates tied to Easter. US holidays on a Saturday move to the Friday and on a Sunday to the Monday; UK holidays on a weekend move to the next free weekday.',
    'Your own days off are added to the country’s. A day off that falls on a weekend is listed but not taken off twice.',
  ],
  faq: [
    {
      q: 'Which holidays are included for each country?',
      a: 'US federal holidays; bank holidays in England and Wales (not Scotland or Northern Ireland); the nine holidays kept in every German state; and the eleven French public holidays. Regional holidays are not included, but you can add them to your list.',
    },
    {
      q: 'Are one-off holidays included, such as a royal jubilee?',
      a: 'No. The lists follow each country’s regular rules for every year, so one-off days and holidays moved for a special occasion are missing, and years before a rule existed may be listed wrongly. Add or remove such days in your own list.',
    },
    {
      q: 'Is this the same as NETWORKDAYS in a spreadsheet?',
      a: 'Yes, with “Count the end date” on (the default) and the same holidays, the count matches: both the start and end dates are counted when they are working days.',
    },
    {
      q: 'How long can my own list be?',
      a: 'Up to 20,000 characters, which is several hundred dates. The list is kept in the page address so that a link reopens the same calculation.',
    },
  ],
});
