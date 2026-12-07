import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'cash-flow-forecast',
  category: 'business',
  title: 'Cash Flow & Runway Forecaster',
  description:
    'Project monthly cash inflows, outflows, ending balance, burn rate, and cash runway across 6 to 24 months with interactive charts and CSV export.',
  intro:
    'A profitable business on paper can still run out of cash if major expenses hit before invoices are paid or revenue ramps up. Mapping expected monthly inflows and outflows alongside your opening bank balance shows where cash tightens months before it happens.\n\nSet your starting cash balance, choose a 6- to 24-month forecast horizon, and add monthly, quarterly, or one-time income and expense lines with optional monthly growth rates. Inspect your cash runway, lowest balance month, interactive balance chart, and full monthly ledger—then export cleanly to CSV or JSON, 100% locally in your browser.',
  keywords: [
    'cash flow forecast',
    'cash flow projection',
    'runway calculator',
    'startup runway',
    'burn rate calculator',
    'monthly cash flow',
    '12 month cash flow',
    'cash balance forecast',
    'net burn',
    'small business cash flow',
  ],
  related: [
    'business/saas-metrics-calculator',
    'business/break-even-calculator',
    'business/npv-irr-calculator',
    'business/payback-period-calculator',
    'business/profit-margin-calculator',
    'business/eoq-calculator',
  ],
  howItWorks: [
    'Each month in the selected horizon sums every active inflow and outflow line scheduled for that month: monthly lines recur every month from their start month, quarterly lines fire every three months, and one-time lines apply in their single scheduled month.',
    'Monthly lines with a non-zero growth rate compound each month from their start month using amount × (1 + rate / 100)^elapsedMonths.',
    'Ending cash for month t equals the prior month ending balance plus total inflows minus total outflows; cash runway measures the first month where the ending balance drops to or below zero, or extrapolates remaining runway from average net burn.',
    'All figures stay strictly inside your browser tab—nothing is saved to a server—and the full monthly ledger exports to RFC 4180 CSV or structured JSON.',
  ],
  faq: [
    {
      q: 'What is the difference between net burn and gross burn?',
      a: 'Gross burn is your total monthly cash outflows (payroll, rent, software, inventory). Net burn is outflows minus inflows—the actual amount your bank balance shrinks each month when expenses exceed cash collected.',
    },
    {
      q: 'How is cash runway calculated?',
      a: 'If your projected ending balance reaches zero or below within the selected forecast horizon, runway is the exact month when cash runs out. If cash stays positive through the horizon while net cash flow is negative in the final months, remaining runway is estimated from ending balance divided by average monthly net burn.',
    },
    {
      q: 'Can I model one-time expenses, annual renewals, or funding rounds?',
      a: 'Yes. Set any inflow or outflow frequency to One-time and pick the start month (for example, Month 3 for an equipment purchase, tax bill, or grant deposit), or use Quarterly for recurring tax estimates and quarterly contracts.',
    },
    {
      q: 'Is my financial forecast uploaded or stored online?',
      a: 'No. Every projection, chart, and CSV/JSON export is computed locally in your browser with zero network requests.',
    },
  ],
});
