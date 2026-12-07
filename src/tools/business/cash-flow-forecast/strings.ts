import { defineStrings } from '@/lib/strings';

/** Every user-visible string for Cash Flow & Runway Forecaster. */
export const s = defineStrings('business/cash-flow-forecast', {
  horizonLabel: 'Horizon',
  horizon6: '6 mo',
  horizon12: '12 mo',
  horizon18: '18 mo',
  horizon24: '24 mo',

  currencyLabel: 'Currency',
  currencyUsd: 'USD ($)',
  currencyEur: 'EUR (€)',
  currencyGbp: 'GBP (£)',
  currencyCad: 'CAD ($)',
  currencyAud: 'AUD ($)',
  currencyJpy: 'JPY (¥)',
  currencyInr: 'INR (₹)',

  exportFormatLabel: 'Export',
  exportCsv: 'CSV',
  exportJson: 'JSON',

  presetsLabel: 'Scenarios:',
  presetSaas: 'SaaS startup',
  presetAgency: 'Client studio',
  presetRetail: 'Seasonal shop',

  settingsPane: 'Setup & cash lines',
  chartPane: 'Balance & monthly net',
  schedulePane: 'Ledger',

  startingCashLabel: 'Starting cash',
  inflowsHeading: 'Cash inflows',
  outflowsHeading: 'Cash outflows',
  addInflow: 'Add inflow',
  addOutflow: 'Add outflow',
  removeLine: (name: string) => `Remove ${name}`,
  newInflowName: 'New revenue stream',
  newOutflowName: 'New expense',

  colName: 'Item',
  colAmount: 'Amount',
  colFrequency: 'Cadence',
  colStartMonth: 'Start mo.',
  colGrowth: 'Mo. growth %',

  freqMonthly: 'Monthly',
  freqQuarterly: 'Quarterly',
  freqOnce: 'One-time',

  statEndingCash: 'Ending cash',
  statRunway: 'Cash runway',
  statAvgNet: 'Avg monthly net',
  statLowestCash: 'Lowest balance',

  statEndingDelta: (delta: string, months: number) => `${delta} over ${months} mo`,
  statRunwayPositive: 'Cash-flow positive',
  statRunwaySustainable: 'Balance stays positive',
  statRunwayDepleted: (month: number) => `Month ${month}`,
  statRunwayDepletedDetail: (monthLabel: string) => `Runs low in ${monthLabel}`,
  statRunwayEstMonths: (months: string) => `${months} mo`,
  statRunwayEstDetail: 'At average net burn',
  statAvgNetSurplus: 'Monthly surplus',
  statAvgNetBurn: 'Monthly net burn',
  statLowestDetail: (monthLabel: string) => `Reached in ${monthLabel}`,

  chartBalanceLegend: 'Ending cash',
  chartNetPosLegend: 'Positive net',
  chartNetNegLegend: 'Negative net',
  chartZeroLine: 'Zero line',
  chartAriaLabel: 'Cash flow balance and monthly net bar chart',

  tableMonth: 'Month',
  tableInflow: 'Inflows',
  tableOutflow: 'Outflows',
  tableNet: 'Net flow',
  tableBalance: 'Ending cash',
  tableTotal: 'Total',

  copy: 'Copy',
  copyWhat: 'Copy forecast export',
  download: 'Download',
  downloadWhat: (ext: string) => `Download cash-flow-forecast.${ext}`,
  exportFilenameBase: 'cash-flow-forecast',

  crunchWarning: (monthLabel: string, amount: string) =>
    `Projected cash dips below zero in ${monthLabel} (${amount}). Adjust revenue timing, trim burn, or plan financing ahead of that month.`,

  privacyNotice:
    'All financial assumptions, projections, charts, and CSV/JSON exports stay 100% inside your browser tab with zero server uploads.',

  // Preset line labels
  lineSaasMrr: 'Recurring subscriptions',
  lineSaasSetup: 'Onboarding & enterprise',
  lineSaasPayroll: 'Team & contractors',
  lineSaasInfra: 'Cloud & software',
  lineSaasMarketing: 'Marketing & ops',
  lineSaasAnnual: 'Annual conference & gear',

  lineAgencyRetainer: 'Monthly retainers',
  lineAgencyProjects: 'Project milestones',
  lineAgencyTeam: 'Payroll & freelancers',
  lineAgencyStudio: 'Office & tools',
  lineAgencyTaxes: 'Quarterly tax reserve',

  lineRetailSales: 'Store & online sales',
  lineRetailHoliday: 'Peak season pop-up',
  lineRetailInventory: 'Inventory restock',
  lineRetailRent: 'Lease & utilities',
  lineRetailStaff: 'Staff payroll',

  monthPrefix: (n: number) => `Month ${n}`,
  monthShort: (n: number) => `M${n}`,
});
