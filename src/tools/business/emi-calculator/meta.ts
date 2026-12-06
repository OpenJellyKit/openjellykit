import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'emi-calculator',
  category: 'business',
  title: 'EMI Calculator',
  description:
    'Work out the equated monthly instalment (EMI) on a home, car or personal loan and how each instalment splits into principal and interest.',
  intro:
    'An equated monthly instalment (EMI) is the fixed amount you pay a lender every month until a loan is cleared. Enter the principal, the annual interest rate and the tenure in years to see the EMI, the total interest payable and the total amount you will hand over.\n\nThe year-by-year table shows how much of what you pay goes to interest and how much reduces the principal. Early instalments are mostly interest; the balance shifts towards principal as the loan ages. A part-prepayment can be modelled as an extra amount paid every month.',
  keywords: [
    'equated monthly instalment',
    'equated monthly installment',
    'home loan',
    'car loan',
    'personal loan',
    'tenure',
    'principal and interest',
    'instalment',
    'prepayment',
  ],
  faq: [
    {
      q: 'How is EMI calculated?',
      a: 'EMI = P × r × (1 + r)^n / ((1 + r)^n − 1), where P is the principal, r the annual rate divided by twelve and n the number of months. For 500,000 at 10.5% over 5 years, that is about 10,746.95 a month.',
    },
    {
      q: 'Does a longer tenure lower the total cost?',
      a: 'No. A longer tenure lowers each EMI but you pay interest for more months, so the total interest rises. Compare the total interest figure for two tenures to see the difference.',
    },
    {
      q: 'Are processing fees or insurance included?',
      a: 'No. The figures cover principal and interest only, at a fixed rate. A floating-rate loan changes its EMI or tenure whenever the rate moves.',
    },
    {
      q: 'Can I see the effect of paying a little more each month?',
      a: 'Yes. Enter it as an extra monthly payment. The result shows how many months sooner the loan closes and how much interest that saves.',
    },
  ],
  preset: {
    of: 'business/loan-calculator',
    values: { amount: 500_000, annualRate: 10.5, years: 5 },
  },
});
