import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'npv-irr-calculator',
  category: 'business',
  title: 'NPV and IRR Calculator',
  description:
    'Work out net present value, internal rate of return and discounted payback for a series of cash flows.',
  intro:
    'Enter what a project costs up front, the cash it returns in each period and the rate you discount at. The calculator gives the net present value, the internal rate of return, the simple and discounted payback periods and the profitability index, with a period-by-period table showing how each flow is discounted.\n\nCash flows can be uneven, and can include later outlays such as a refit or decommissioning. When the flows change sign more than once and several rates make the NPV zero, every one of them is shown with a warning rather than a single misleading figure.',
  keywords: [
    'net present value',
    'internal rate of return',
    'discounted cash flow',
    'dcf',
    'payback period',
    'profitability index',
    'capital budgeting',
    'investment appraisal',
    'cost of capital',
    'hurdle rate',
  ],
  related: [
    'business/payback-period-calculator',
    'business/roi-calculator',
    'business/cagr-calculator',
    'business/depreciation-calculator',
    'business/break-even-calculator',
    'business/cash-flow-forecast',
  ],
  howItWorks: [
    'The initial investment sits at period 0 and is not discounted. Each later cash flow is divided by (1 + rate) raised to the number of its period, and the NPV is the sum of all of them.',
    'The IRR is the rate at which the NPV is exactly zero. The calculator scans rates from −99% to 10,000% a period for every change of sign in the NPV, then narrows each one down by bisection, so it finds every root rather than whichever one a guess happens to converge on.',
    'Payback is the point where the running total, plain or discounted, stops being negative, assuming money arrives evenly through the period in which that happens.',
    'The profitability index is the present value of the later cash flows divided by the initial investment. Above 1 means the project returns more than the discount rate.',
  ],
  faq: [
    {
      q: 'Why does my spreadsheet give a different NPV?',
      a: 'Spreadsheet NPV functions treat their first value as arriving one period from now and discount it. Here the initial investment is paid today and is not discounted. To match, put only the later flows inside the spreadsheet function and subtract the investment outside it.',
    },
    {
      q: 'Why are several IRRs shown?',
      a: 'When the cash flows switch between money in and money out more than once, the NPV can cross zero at more than one rate, and each of them is mathematically an IRR. None of them is a reliable measure on its own; use the NPV at your own discount rate instead.',
    },
    {
      q: 'Can I use monthly or quarterly cash flows?',
      a: 'Yes. Choose the period length and enter the discount rate for one such period: for a 12% annual rate with monthly flows, about 0.949% a month (compounding) or 1% (simple). The IRR shown is per period too. Up to 600 cash flows are accepted.',
    },
    {
      q: 'How do I enter money going out in a later period?',
      a: 'Write it with a minus sign or in brackets, such as -2,000 or (2000). Use a dot for decimals; commas are read only as thousands separators.',
    },
    {
      q: 'Are my figures sent anywhere?',
      a: 'No. Everything is calculated in this tab. The inputs are kept in the page address so you can bookmark or share them.',
    },
  ],
});
