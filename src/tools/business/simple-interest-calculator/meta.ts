import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'simple-interest-calculator',
  category: 'business',
  title: 'Simple Interest Calculator',
  description:
    'Calculate simple interest and the final amount from a principal, an annual rate and a time in days, months or years.',
  intro:
    'Simple interest is charged or earned on the original principal only, never on interest already added. Enter the principal, the annual rate and the time, in days, months or years, to get the interest and the amount at the end, with the working shown as principal × rate × time.\n\nFor a term in days you can choose a 365-day year or the 360-day banker’s year that some short-term loans and money-market deposits use. The result also shows what the same rate would have earned compounded yearly, so you can see what simple interest leaves out.',
  keywords: [
    'interest',
    'principal rate time',
    'prt',
    'flat rate',
    'i = prt',
    'banker year',
    'actual 360',
    'actual 365',
    'short term loan',
    'deposit interest',
  ],
  related: [
    'business/compound-interest-calculator',
    'business/loan-calculator',
    'business/emi-calculator',
    'business/rule-of-72',
  ],
  howItWorks: [
    'Interest = principal × annual rate × time in years. Months are counted as twelfths of a year.',
    'A term in days is divided by the number of days in a year you choose: 365, or 360 for the banker’s year. A 360-day year gives slightly more interest for the same number of days.',
    'The final amount is the principal plus the interest. Figures are rounded to the cent only for display.',
  ],
  faq: [
    {
      q: 'When is simple interest used?',
      a: 'Mostly for short-term arrangements: some personal and car loans with a flat rate, short deposits, bonds paying a fixed coupon that is not reinvested, and interest on late invoices. Most savings accounts and mortgages compound instead.',
    },
    {
      q: 'Why does the compounded figure differ?',
      a: 'With compounding, each year’s interest is added to the balance and earns interest itself. Over one year or less, yearly compounding gives no extra, so that line only appears for longer terms.',
    },
    {
      q: 'What is the 360-day year?',
      a: 'A convention, sometimes called Actual/360, in which a year is treated as 360 days when counting daily interest. It is common in money markets and commercial lending in some countries.',
    },
    {
      q: 'What are the limits?',
      a: 'Rates up to 1,000% a year and times up to 100 years, in whichever unit you choose.',
    },
  ],
});
