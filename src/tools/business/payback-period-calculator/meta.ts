import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'payback-period-calculator',
  category: 'business',
  title: 'Payback Period Calculator',
  description:
    'Find how long an investment takes to earn back its cost, with simple and discounted payback from your cash flows.',
  intro:
    'Enter what an investment costs up front and the cash it brings in each period, either the same amount every period or a list that changes from one period to the next. The calculator finds when the running total of cash returns reaches zero: the payback period, worked out to a fraction of a period.\n\nIt also gives the discounted payback, which counts later cash as worth less than cash today, along with the net cash and net present value over the periods entered and a period-by-period table you can check line by line.',
  keywords: [
    'payback',
    'discounted payback',
    'break even time',
    'investment recovery',
    'capital budgeting',
    'cash flow',
    'how long to recoup',
    'return on investment time',
  ],
  related: [
    'business/npv-irr-calculator',
    'business/roi-calculator',
    'business/break-even-calculator',
    'business/cash-flow-forecast',
    'business/cagr-calculator',
  ],
  howItWorks: [
    'The investment is counted as a negative running total at the start. Each period’s cash flow is added to it in turn.',
    'The payback period is the point where the running total reaches zero. Cash is assumed to arrive evenly through each period, so the fraction is found on a straight line within the period where it crosses.',
    'For the discounted payback, each cash flow is first divided by (1 + rate) raised to its period number. A yearly rate is converted to the equivalent rate per quarter or per month.',
    'Cash flows can be negative, such as a later repair. If the running total drops below zero again after payback, the result says so.',
  ],
  faq: [
    {
      q: 'What is the difference between simple and discounted payback?',
      a: 'Simple payback adds up cash flows as they are. Discounted payback first reduces each future amount by the discount rate, so it is always as long or longer, and it may never be reached when the rate is high.',
    },
    {
      q: 'How do I enter cash flows that change every year?',
      a: 'Choose “Different each period” and type one amount per line, in order: the first line is period 1. Commas between thousands, currency signs and minus signs are accepted. Up to 1,200 periods.',
    },
    {
      q: 'Can I use months instead of years?',
      a: 'Yes. Choose whether each period is a year, a quarter or a month. The discount rate is still entered per year and is converted to the matching rate per period.',
    },
    {
      q: 'Why is payback not the whole story?',
      a: 'Payback ignores everything after the cost is recovered, so a project that pays back fast but stops earning can look better than one that earns for years. Look at the net present value alongside it.',
    },
    {
      q: 'Is the link safe to share?',
      a: 'The figures you enter are kept in the page address so a copied link reopens the same calculation. Nothing is sent anywhere; leave out anything you would not want in a link.',
    },
  ],
});
