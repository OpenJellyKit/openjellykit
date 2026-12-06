import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'salary-converter',
  category: 'business',
  title: 'Salary Converter',
  description:
    'Convert pay between hourly, daily, weekly, monthly and annual amounts for the hours and weeks you actually work.',
  intro:
    'Enter a pay figure, choose whether it is per hour, day, week, month or year, and set your hours a day, days a week and paid weeks a year. The converter shows the same pay for every period at once.\n\nUseful for comparing a salaried job with an hourly contract, checking a job advert against your current pay, or turning an annual figure into what a month or an hour is really worth.',
  keywords: [
    'hourly to annual',
    'annual to hourly',
    'wage calculator',
    'pay calculator',
    'hourly wage',
    'yearly income',
    'per hour',
    'pay rate',
  ],
  related: [
    'business/freelance-rate-calculator',
    'business/commission-calculator',
    'business/inflation-calculator',
    'calc/percentage-calculator',
    'calc/unit-converter',
  ],
  howItWorks: [
    'The pay is first turned into a yearly amount: an hourly rate × hours a day × days a week × paid weeks a year, a daily rate × days × weeks, a weekly figure × weeks, or a monthly figure × 12.',
    'Every other period is the yearly amount divided back down the same way. A month is always a twelfth of the year.',
    'All figures are gross: before tax, deductions or overtime.',
  ],
  faq: [
    {
      q: 'Why is monthly pay not four times the weekly pay?',
      a: 'Because a month is longer than four weeks. A 52-week year has 4.33 weeks a month on average, so 1,000 a week is about 4,333 a month, not 4,000.',
    },
    {
      q: 'Should I use 52 weeks?',
      a: 'If holidays and public holidays are paid, yes. If you are paid only for weeks you work, such as on many hourly contracts, enter the weeks you actually expect to work.',
    },
    {
      q: 'Does it work out take-home pay?',
      a: 'No. It converts gross pay between periods. Tax and deductions depend on your country and circumstances, which this tool does not try to model.',
    },
  ],
});
