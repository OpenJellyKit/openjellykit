import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'loan-calculator',
  category: 'business',
  title: 'Loan Calculator',
  description:
    'Calculate monthly repayments, total interest and a full amortization schedule for any loan, and see what an extra monthly payment saves.',
  intro:
    'Enter an amount, an interest rate and a term to see the monthly repayment, the total interest over the life of the loan and a year-by-year schedule of how the balance falls. It works for mortgages, car loans, personal loans and business finance alike.\n\nAdd an extra monthly payment to see how much sooner the loan is cleared and how much interest that saves.',
  keywords: [
    'loan',
    'mortgage',
    'repayment',
    'monthly payment',
    'amortization',
    'amortisation',
    'interest',
    'apr',
    'car loan',
    'personal loan',
    'payoff',
    'emi',
  ],
  related: [
    'calc/percentage-calculator',
    'business/profit-margin-calculator',
    'business/invoice-generator',
    'calc/unit-converter',
  ],
  howItWorks: [
    'The repayment comes from the standard annuity formula, which finds the fixed monthly amount that clears the balance exactly at the end of the term.',
    'Each month, interest is charged on the remaining balance at one twelfth of the annual rate. The rest of the payment reduces the balance.',
    'Any extra payment goes straight to the balance, so later months accrue less interest and the loan ends early.',
    'Figures are worked out at full precision and rounded to the cent only for display, so the monthly amount times the number of payments can differ slightly from the total. A lender rounds each payment as it is taken, which can make the last payment on a real statement a little different.',
  ],
  faq: [
    {
      q: 'Why does most of my early payment go to interest?',
      a: 'Interest is charged on what you still owe, and at the start you owe nearly everything. As the balance falls, the interest share shrinks and more of each payment reduces the debt.',
    },
    {
      q: 'Is the rate here the same as APR?',
      a: 'Enter the nominal annual interest rate. An APR quoted by a lender may also fold in fees, so a repayment calculated from APR alone will be close but not identical to your statement.',
    },
    {
      q: 'Does it handle interest-free loans?',
      a: 'Yes. At 0% the repayment is simply the amount divided by the number of months.',
    },
    {
      q: 'Are my figures sent anywhere?',
      a: 'No. The calculation runs in this tab. The inputs are kept in the page address so you can bookmark them, and that part of an address is never sent to a server.',
    },
  ],
});
