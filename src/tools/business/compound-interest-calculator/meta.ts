import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'compound-interest-calculator',
  category: 'business',
  title: 'Compound Interest Calculator',
  description:
    'Project how savings grow with compound interest and regular deposits, with a year-by-year table of interest and balance.',
  intro:
    'Enter a starting amount, an interest rate, how often it compounds and how long you will leave it, and see the final balance, how much of it you paid in and how much is interest. Add a regular monthly or yearly deposit to model a savings plan, and choose whether each deposit lands at the start or the end of its period.\n\nThe table shows every year: what you have deposited so far, the interest earned that year and the balance at its end. The effective annual rate shows what the compounding frequency is really worth.',
  keywords: [
    'interest',
    'savings growth',
    'investment growth',
    'future value',
    'apy',
    'aer',
    'effective annual rate',
    'monthly deposit',
    'compounding',
    'interest on interest',
  ],
  related: [
    'business/sip-calculator',
    'business/savings-goal-calculator',
    'business/simple-interest-calculator',
    'business/rule-of-72',
    'business/cagr-calculator',
    'business/inflation-calculator',
  ],
  howItWorks: [
    'The starting amount grows by (1 + r/n) each compounding period, where r is the annual rate and n the number of compounding periods a year.',
    'When deposits and compounding happen at different frequencies, deposits earn the equivalent rate for their own period, so a monthly deposit compounded yearly still earns its share of the year. Some banks pay nothing on money deposited between compounding dates, which gives a little less.',
    'Every figure comes from the closed-form future-value formula rather than a running total, so no rounding error builds up over long terms. Amounts are rounded to the cent only for display.',
    'The effective annual rate is what one year of compounding at the stated rate adds, the figure banks call APY or AER.',
  ],
  faq: [
    {
      q: 'Does compounding daily instead of monthly make much difference?',
      a: 'Less than people expect. At 5% a year, monthly compounding gives an effective rate of about 5.116% and daily about 5.127%. The rate itself and the time you leave the money matter far more.',
    },
    {
      q: 'Should deposits be at the start or the end of the period?',
      a: 'Choose the start if you pay in as soon as each month begins, so every deposit earns interest for that whole period. Choose the end if you save what is left over each month. The start always gives a slightly larger balance.',
    },
    {
      q: 'Are tax, fees and inflation included?',
      a: 'No. The figures are gross growth at a constant rate. Real returns vary year to year, and tax, fees and inflation all reduce what you end up with.',
    },
    {
      q: 'What are the limits?',
      a: 'Rates up to 100% a year and terms up to 100 years. A fractional term is rounded to whole deposit periods.',
    },
    {
      q: 'Are my figures sent anywhere?',
      a: 'No. The calculation runs in this tab. The inputs are kept in the page address so you can bookmark them, and that part of an address is never sent to a server.',
    },
  ],
});
