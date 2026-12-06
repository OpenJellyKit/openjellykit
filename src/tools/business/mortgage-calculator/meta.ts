import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'mortgage-calculator',
  category: 'business',
  title: 'Mortgage Calculator',
  description:
    'Estimate the full monthly cost of a home loan, with down payment, property tax, insurance, PMI and fees, plus a yearly amortization table.',
  intro:
    'A mortgage payment is more than the loan repayment. Enter the home price, your down payment as a percentage or an amount, the interest rate and the term, then the yearly property tax and home insurance and any monthly HOA or service fees, to see what leaves your account each month.\n\nIf you put down less than 20%, it adds private mortgage insurance (PMI) at the rate you give and shows when it is scheduled to stop. The year-by-year table shows how much principal and interest you pay each year and what you still owe at its end.',
  keywords: [
    'home loan',
    'house payment',
    'piti',
    'down payment',
    'property tax',
    'homeowners insurance',
    'private mortgage insurance',
    'hoa',
    'amortization schedule',
    'monthly mortgage payment',
    'loan to value',
  ],
  related: [
    'business/loan-calculator',
    'business/emi-calculator',
    'business/savings-goal-calculator',
    'business/compound-interest-calculator',
    'business/simple-interest-calculator',
  ],
  howItWorks: [
    'The loan is the price minus the down payment. Principal and interest come from the standard fixed-rate formula, with interest charged monthly at one twelfth of the annual rate.',
    'Property tax and insurance are spread evenly over twelve months and added to the payment, as they are when a lender collects them in escrow. HOA fees are added as entered.',
    'PMI applies only when the loan is more than 80% of the price. It is charged at the yearly rate you enter on the original loan amount, and included until the scheduled balance falls to 78% of the price.',
    'Balances come from the closed-form formula rather than a running total, so no rounding error builds up over a 30-year term. Amounts are rounded to the cent only for display.',
  ],
  faq: [
    {
      q: 'What PMI rate should I enter?',
      a: 'Lenders quote PMI as a yearly percentage of the loan, often somewhere between 0.3% and 1.5% depending on your credit score and down payment. Use the figure from your loan estimate, or 0 if your loan has no mortgage insurance.',
    },
    {
      q: 'Why does PMI stop at 78% rather than 80%?',
      a: 'In the United States, PMI on a conventional loan must end automatically when the balance is scheduled to reach 78% of the original value. You can usually ask to cancel it from 80%. The calculator shows the automatic date. FHA loans follow different rules.',
    },
    {
      q: 'Are property tax and insurance fixed for the whole term?',
      a: 'Here they are, because no one can know future rates. In practice both tend to rise, so the later payments in a real escrow account are usually higher than shown.',
    },
    {
      q: 'Does it handle adjustable-rate mortgages?',
      a: 'No. It assumes one fixed rate for the whole term. For an adjustable loan, run it once at the starting rate and again at a higher rate to see the range.',
    },
    {
      q: 'What are the limits?',
      a: 'Terms from 1 to 50 years, interest rates up to 100% and PMI up to 10% a year.',
    },
  ],
});
