import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'freelance-rate-calculator',
  category: 'business',
  title: 'Freelance Rate Calculator',
  description:
    'Work back from the income you want to the hourly and day rate you need, allowing for expenses, tax and unbilled time.',
  intro:
    'Freelancers and contractors cannot bill every working hour, and they pay their own costs and tax. Enter the income you want to keep, your yearly business expenses, your tax rate, the weeks you take off and how much of your working time is billable. The calculator gives the minimum hourly, day and weekly rates that reach the goal, and shows each step of the working.\n\nIt is a planning figure, not a quote: market rates for your field and your clients matter too.',
  keywords: [
    'hourly rate',
    'day rate',
    'contractor rate',
    'consulting rate',
    'what to charge',
    'billable hours',
    'self employed',
    'pricing my time',
  ],
  related: [
    'business/salary-converter',
    'business/profit-margin-calculator',
    'business/invoice-generator',
    'business/commission-calculator',
    'business/inflation-calculator',
  ],
  howItWorks: [
    'The income goal is grossed up for tax: profit needed = income ÷ (1 − tax rate). Business expenses are added to give the revenue needed.',
    'Billable hours are the working weeks (52 minus weeks off) × days a week × hours a day × the billable share.',
    'The hourly rate is the revenue needed divided by the billable hours. The day rate is that times your hours a day, and the weekly rate is the day rate times your days a week.',
  ],
  faq: [
    {
      q: 'Why is the rate so much higher than a salary divided by hours?',
      a: 'An employee is paid for holidays, sick days and time in meetings, and the employer covers equipment and some taxes. As a freelancer those come out of your billed hours, so each one has to carry more.',
    },
    {
      q: 'How does it treat tax?',
      a: 'As one flat effective rate on profit. Real tax has bands, allowances and social contributions that differ by country, so use the rate you actually paid last year, or ask an accountant for an estimate.',
    },
    {
      q: 'What billable share should I use?',
      a: 'Count the hours you can invoice, not the hours you work. Many freelancers bill 50 to 75% of their time once sales, admin, quoting and learning are counted.',
    },
  ],
});
