import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'sip-calculator',
  category: 'business',
  title: 'SIP Calculator',
  description:
    'Estimate what a systematic investment plan of a fixed monthly amount could be worth at an expected annual return.',
  intro:
    'A systematic investment plan (SIP) puts the same amount into a fund every month. Enter that monthly amount, the annual return you expect and how many years you will keep investing, and see the estimated value at the end, how much you put in and how much is estimated gain.\n\nIt starts the way most SIP illustrations are worked: the expected return is divided by twelve and compounded monthly, and each instalment is invested at the start of its month. You can add a lump sum, or change any of those assumptions, in the form.',
  keywords: [
    'systematic investment plan',
    'mutual fund',
    'monthly investment',
    'sip returns',
    'sip maturity',
    'expected return',
    'wealth gained',
    'invested amount',
  ],
  related: [
    'business/compound-interest-calculator',
    'business/cagr-calculator',
    'business/savings-goal-calculator',
    'business/inflation-calculator',
  ],
  faq: [
    {
      q: 'Is the result what my fund will actually pay?',
      a: 'No. A fund does not earn a fixed return: its value goes up and down, and the real outcome can be higher or lower. The figure here is what the instalments would grow to if the return you enter were earned steadily every month.',
    },
    {
      q: 'Why does my fund statement show a different value?',
      a: 'Statements reflect the actual unit prices on each purchase date, expense ratios already deducted, any exit load and the timing of each instalment. This calculation assumes a smooth monthly return and ignores costs and tax.',
    },
    {
      q: 'What formula does it use?',
      a: 'The future value of a series of payments made at the start of each month: P × ((1 + i)^n − 1) / i × (1 + i), where i is the annual return divided by twelve and n the number of months. For 5,000 a month at 12% for 10 years that gives about 1,161,695.',
    },
    {
      q: 'Can I include a one-off lump sum as well?',
      a: 'Yes. Put it in the starting amount field. It compounds alongside the monthly instalments for the whole period.',
    },
  ],
  preset: {
    of: 'business/compound-interest-calculator',
    values: {
      principal: 0,
      contribution: 5000,
      contributionFrequency: 'monthly',
      annualRate: 12,
      compounding: 'monthly',
      years: 10,
      timing: 'start',
    },
  },
});
