import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'depreciation-calculator',
  category: 'business',
  title: 'Depreciation Calculator',
  description:
    'Build a year-by-year depreciation schedule by straight line, declining balance or the sum of the years’ digits.',
  intro:
    'Enter what an asset cost, what it should be worth at the end and how many years it will be used. The calculator lays out the depreciation for every year, the running total and the book value left at each year end.\n\nCompare straight line, declining balance (150%, double, 2.5× or 3×, with an optional switch to straight line) and the sum of the years’ digits, and start part-way through a financial year if the asset was bought mid-year.',
  keywords: [
    'straight line depreciation',
    'double declining balance',
    'ddb',
    'sum of years digits',
    'syd',
    'book value',
    'salvage value',
    'residual value',
    'fixed asset',
    'amortization schedule',
    'accounting',
  ],
  related: [
    'business/npv-irr-calculator',
    'business/payback-period-calculator',
    'business/loan-calculator',
    'business/roi-calculator',
    'business/break-even-calculator',
  ],
  howItWorks: [
    'Straight line takes the cost less the salvage value and spreads it evenly over the life.',
    'Declining balance multiplies the book value at the start of each year by the chosen multiple of the straight-line rate, and never takes the book value below salvage. With the switch on, a year takes the straight-line share of what is left whenever that is larger, so the asset reaches salvage on time.',
    'Sum of the years’ digits weights the years by the life remaining: with a five-year life the first year takes 5/15 of the depreciable amount, the last 1/15.',
    'With a partial first year, each year of life is split between two financial years in proportion to the months, and the schedule runs one year longer. Amounts are rounded to the cent on the running total, so the years add up exactly.',
  ],
  faq: [
    {
      q: 'Which method should I use?',
      a: 'Straight line is the simplest and the most common in financial statements. Declining balance and the sum of the years’ digits charge more early on, which suits assets that lose value or usefulness quickly, such as vehicles and computers. Your accountant or your accounting standard decides which is acceptable.',
    },
    {
      q: 'Does this follow MACRS or other tax tables?',
      a: 'No. Tax systems prescribe their own classes, rates and conventions. This tool computes the standard accounting methods; use your tax authority’s tables or software for a tax return.',
    },
    {
      q: 'Why does the book value stay above salvage without the switch?',
      a: 'Declining balance takes a percentage of what is left, so on its own it never quite reaches the salvage value. Turning on the switch to straight line writes off the remainder evenly once that gives the larger amount, which is what spreadsheet VDB functions do by default.',
    },
    {
      q: 'Are my figures sent anywhere?',
      a: 'No. Everything is calculated in this tab. The inputs are kept in the page address so you can bookmark or share the schedule.',
    },
  ],
});
