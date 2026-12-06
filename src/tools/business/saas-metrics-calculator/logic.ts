import { ToolError } from '@/lib/errors';
import { formatFixed, formatNumber } from '@/lib/format';
import type { Readout, ReadoutSection, Tone } from '@/lib/readout';
import type { Inputs } from './options';
import { s } from './strings';

const MAX_AMOUNT = 1e13;
const MAX_COUNT = 1e10;

export type SaasMetrics = {
  endMrr: number;
  arr: number;
  netNewMrr: number;
  /** Net new MRR as a fraction of the starting MRR; null with no starting MRR. */
  growth: number | null;
  endCustomers: number;
  /** Month-end MRR per month-end customer; null with no customers left. */
  arpa: number | null;
  /** Cancelled customers as a fraction of the starting customers. */
  customerChurn: number | null;
  /** Contraction plus churned MRR as a fraction of the starting MRR. */
  revenueChurn: number | null;
  /** Starting MRR plus expansion, less contraction and churn, as a fraction of the starting MRR. */
  netRetention: number | null;
  /** New plus expansion MRR over contraction plus churned MRR. */
  quickRatio: number | null;
  /** Months a customer is expected to stay: 1 / monthly churn. */
  lifetimeMonths: number | null;
  /** Gross profit a customer is expected to bring in over its lifetime. */
  ltv: number | null;
  cac: number | null;
  ltvToCac: number | null;
  /** Months of a customer's gross profit needed to earn back its acquisition cost. */
  cacPaybackMonths: number | null;
};

const ratio = (top: number, bottom: number): number | null => (bottom > 0 ? top / bottom : null);

export function saasMetrics(inputs: Inputs): SaasMetrics {
  const amounts = [
    inputs.startMrr,
    inputs.newMrr,
    inputs.expansionMrr,
    inputs.contractionMrr,
    inputs.churnedMrr,
  ];
  if (!amounts.every((value) => value >= 0)) throw new ToolError(s.enterAmounts);
  const counts = [inputs.startCustomers, inputs.newCustomers, inputs.lostCustomers];
  if (!counts.every((value) => Number.isInteger(value) && value >= 0)) {
    throw new ToolError(s.enterCounts);
  }
  if (!(inputs.grossMargin >= 0 && inputs.grossMargin <= 100)) throw new ToolError(s.enterMargin);
  if (!(inputs.salesMarketing >= 0)) throw new ToolError(s.enterSpend);
  if (Math.max(...amounts, inputs.salesMarketing) > MAX_AMOUNT || Math.max(...counts) > MAX_COUNT) {
    throw new ToolError(s.tooLarge);
  }
  const lostMrr = inputs.contractionMrr + inputs.churnedMrr;
  // A cent of slack: amounts typed with decimals do not add up exactly in binary.
  if (lostMrr > inputs.startMrr + 0.005) throw new ToolError(s.tooMuchLost);
  if (inputs.lostCustomers > inputs.startCustomers) throw new ToolError(s.tooManyLost);

  const gainedMrr = inputs.newMrr + inputs.expansionMrr;
  const netNewMrr = gainedMrr - lostMrr;
  const endMrr = inputs.startMrr + netNewMrr;
  const endCustomers = inputs.startCustomers + inputs.newCustomers - inputs.lostCustomers;
  const arpa = ratio(endMrr, endCustomers);
  const margin = inputs.grossMargin / 100;
  const customerChurn = ratio(inputs.lostCustomers, inputs.startCustomers);
  const churning = customerChurn !== null && customerChurn > 0 ? customerChurn : null;
  const lifetimeMonths = churning === null ? null : 1 / churning;
  const ltv = churning === null || arpa === null ? null : (arpa * margin) / churning;
  const cac = ratio(inputs.salesMarketing, inputs.newCustomers);
  const monthlyProfit = arpa === null ? null : arpa * margin;
  return {
    endMrr,
    arr: endMrr * 12,
    netNewMrr,
    growth: ratio(netNewMrr, inputs.startMrr),
    endCustomers,
    arpa,
    customerChurn,
    revenueChurn: ratio(lostMrr, inputs.startMrr),
    netRetention: ratio(inputs.startMrr + inputs.expansionMrr - lostMrr, inputs.startMrr),
    quickRatio: ratio(gainedMrr, lostMrr),
    lifetimeMonths,
    ltv,
    cac,
    ltvToCac: ltv === null || cac === null ? null : ratio(ltv, cac),
    cacPaybackMonths: cac === null || monthlyProfit === null ? null : ratio(cac, monthlyProfit),
  };
}

// Adding zero turns -0 into 0, so nothing prints as "-0.00".
const money = (value: number) => formatFixed(Math.round(value * 100) / 100 + 0, 2);
const percent = (fraction: number) => s.percent(formatNumber(fraction * 100, 2));
const optional = (value: number | null, show: (value: number) => string) =>
  value === null ? s.notAvailable : show(value);

export function saasReadout(inputs: Inputs): Readout {
  const m = saasMetrics(inputs);
  const ratioText = m.ltvToCac === null ? null : s.ratio(formatNumber(m.ltvToCac, 2));

  let tone: Tone = 'info';
  let summary = s.summaryNoRatio(money(m.endMrr), money(m.arr));
  if (m.ltvToCac !== null && ratioText !== null) {
    if (m.ltvToCac >= 3) {
      tone = 'ok';
      summary = s.summaryHealthy(ratioText);
    } else if (m.ltvToCac >= 1) {
      tone = 'warn';
      summary = s.summaryThin(ratioText);
    } else {
      tone = 'danger';
      summary = s.summaryLosing(ratioText);
    }
  }

  const notes: ReadoutSection[] = [];
  const note = (text: string) => notes.push({ kind: 'note', tone: 'neutral', text });
  if (inputs.startCustomers === 0) note(s.noStartCustomers);
  else if (inputs.lostCustomers === 0) note(s.noChurn);
  if (inputs.newCustomers === 0) note(s.noNewCustomers);
  if (m.endCustomers === 0) note(s.noEndCustomers);
  if (inputs.startMrr === 0) note(s.noStartMrr);
  if (m.quickRatio === null && inputs.startMrr > 0) note(s.noLosses);

  return {
    summary: { tone, text: summary },
    sections: [
      {
        kind: 'stats',
        stats: [
          { label: s.mrr, value: money(m.endMrr) },
          { label: s.arr, value: money(m.arr), hint: s.arrHint },
          {
            label: s.netNewMrr,
            value: money(m.netNewMrr),
            hint: m.growth === null ? undefined : s.growth(percent(m.growth)),
          },
          { label: s.customerChurn, value: optional(m.customerChurn, percent) },
          { label: s.ltv, value: optional(m.ltv, money) },
          { label: s.cac, value: optional(m.cac, money) },
          { label: s.ltvCac, value: ratioText ?? s.notAvailable },
          {
            label: s.cacPayback,
            value: optional(m.cacPaybackMonths, (value) => s.months(formatNumber(value, 1))),
          },
        ],
      },
      ...notes,
      {
        kind: 'rows',
        title: s.detail,
        rows: [
          { label: s.revenueChurn, value: optional(m.revenueChurn, percent), mono: true },
          { label: s.nrr, value: optional(m.netRetention, percent), mono: true },
          {
            label: s.quickRatio,
            value: optional(m.quickRatio, (value) => formatNumber(value, 2)),
            mono: true,
          },
          { label: s.arpa, value: optional(m.arpa, money), mono: true },
          { label: s.endCustomers, value: formatNumber(m.endCustomers, 0), mono: true },
          {
            label: s.lifetime,
            value: optional(m.lifetimeMonths, (value) => s.months(formatNumber(value, 1))),
            mono: true,
          },
        ],
      },
    ],
  };
}
