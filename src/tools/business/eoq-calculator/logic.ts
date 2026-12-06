import { ToolError } from '@/lib/errors';
import { formatFixed, formatNumber } from '@/lib/format';
import type { Readout } from '@/lib/readout';
import type { Inputs } from './options';
import { s } from './strings';

/**
 * One-sided standard normal quantiles for the offered service levels, to four decimals: the
 * number of standard deviations of lead-time demand that safety stock must cover.
 */
export const Z_SCORES: Record<Inputs['serviceLevel'], number> = {
  '90': 1.2816,
  '95': 1.6449,
  '97.5': 1.96,
  '98': 2.0537,
  '99': 2.3263,
  '99.5': 2.5758,
  '99.9': 3.0902,
};

export type CostRow = {
  share: number;
  quantity: number;
  ordering: number;
  holding: number;
  total: number;
};

export type EoqResult = {
  /** The cost-minimising order size, usually fractional. */
  eoq: number;
  /** The whole number of units next to the EOQ with the lower total cost. */
  quantity: number;
  ordersPerYear: number;
  daysBetweenOrders: number;
  dailyDemand: number;
  leadTimeDemand: number;
  z: number;
  /** Exact safety stock: z × daily standard deviation × √lead time. */
  safetyStockExact: number;
  /** Safety stock rounded up to whole units, so the service level is not undershot. */
  safetyStock: number;
  /** Lead-time demand plus safety stock, rounded up to whole units. */
  reorderPoint: number;
  annualOrdering: number;
  annualHolding: number;
  safetyHolding: number;
  /** Ordering plus cycle-stock holding at the whole-unit quantity. */
  totalCost: number;
  averageStock: number;
  table: CostRow[];
};

const MAX_AMOUNT = 1e12;
const SHARES = [0.5, 0.75, 1, 1.25, 1.5, 2];

/** Rounds up, but forgives the last bits of float error (7.000000000001 stays 7). */
function ceilUnits(value: number): number {
  const near = Math.round(value);
  return Math.abs(value - near) < 1e-9 * Math.max(1, value) ? near : Math.ceil(value);
}

function costAt(quantity: number, demand: number, orderCost: number, holdingCost: number) {
  const ordering = (demand / quantity) * orderCost;
  const holding = (quantity / 2) * holdingCost;
  return { ordering, holding, total: ordering + holding };
}

export function eoqPlan(inputs: Inputs): EoqResult {
  const { annualDemand, orderCost, holdingCost, daysPerYear, leadTime, demandSd } = inputs;
  if (!(annualDemand > 0)) throw new ToolError(s.enterDemand);
  if (!(orderCost > 0)) throw new ToolError(s.enterOrderCost);
  if (!(holdingCost > 0)) throw new ToolError(s.enterHoldingCost);
  if (!(daysPerYear >= 1 && daysPerYear <= 366)) throw new ToolError(s.enterDays);
  if (!(leadTime >= 0 && leadTime <= 3650)) throw new ToolError(s.enterLeadTime);
  if (!(demandSd >= 0)) throw new ToolError(s.enterSd);
  if (Math.max(annualDemand, orderCost, holdingCost, demandSd) > MAX_AMOUNT) {
    throw new ToolError(s.tooLarge);
  }
  const z = Z_SCORES[inputs.serviceLevel] ?? Z_SCORES['95'];

  const eoq = Math.sqrt((2 * annualDemand * orderCost) / holdingCost);
  // A tiny holding cost can push the quotient past the largest double.
  if (!Number.isFinite(eoq)) throw new ToolError(s.tooLarge);
  // Total cost is convex in the order size, so the cheaper of the two whole neighbours is the
  // best whole quantity. Never order less than one unit.
  const low = Math.max(1, Math.floor(eoq));
  const high = Math.max(1, Math.ceil(eoq));
  const quantity =
    costAt(low, annualDemand, orderCost, holdingCost).total <=
    costAt(high, annualDemand, orderCost, holdingCost).total
      ? low
      : high;
  const cost = costAt(quantity, annualDemand, orderCost, holdingCost);

  const ordersPerYear = annualDemand / quantity;
  const dailyDemand = annualDemand / daysPerYear;
  const leadTimeDemand = dailyDemand * leadTime;
  const safetyStockExact = z * demandSd * Math.sqrt(leadTime);
  const safetyStock = ceilUnits(safetyStockExact);
  const reorderPoint = ceilUnits(leadTimeDemand + safetyStockExact);

  const table = SHARES.map((share) => {
    const size = Math.max(1, Math.round(eoq * share));
    return { share, quantity: size, ...costAt(size, annualDemand, orderCost, holdingCost) };
  });

  return {
    eoq,
    quantity,
    ordersPerYear,
    daysBetweenOrders: daysPerYear / ordersPerYear,
    dailyDemand,
    leadTimeDemand,
    z,
    safetyStockExact,
    safetyStock,
    reorderPoint,
    annualOrdering: cost.ordering,
    annualHolding: cost.holding,
    safetyHolding: safetyStock * holdingCost,
    totalCost: cost.total,
    averageStock: quantity / 2 + safetyStock,
    table,
  };
}

export function eoqReadout(inputs: Inputs): Readout {
  const r = eoqPlan(inputs);
  const money = (value: number) => formatFixed(value, 2);
  const whole = (value: number) => formatNumber(value, 0);
  return {
    summary: { tone: 'info', text: s.summary(whole(r.quantity), whole(r.reorderPoint)) },
    sections: [
      {
        kind: 'stats',
        stats: [
          {
            label: s.eoq,
            value: whole(r.quantity),
            hint: r.quantity === r.eoq ? undefined : s.eoqHint(formatNumber(r.eoq, 2)),
          },
          { label: s.reorderPoint, value: whole(r.reorderPoint), hint: s.reorderHint },
          {
            label: s.safetyStock,
            value: whole(r.safetyStock),
            hint: s.safetyHint(formatFixed(r.z, 4)),
          },
          { label: s.totalCost, value: money(r.totalCost) },
        ],
      },
      ...(inputs.demandSd === 0 && inputs.leadTime > 0
        ? [{ kind: 'note' as const, tone: 'neutral' as const, text: s.noSafety }]
        : []),
      {
        kind: 'rows',
        title: s.schedule,
        rows: [
          { label: s.ordersPerYear, value: formatNumber(r.ordersPerYear, 2), mono: true },
          { label: s.daysBetween, value: formatNumber(r.daysBetweenOrders, 1), mono: true },
          { label: s.dailyDemand, value: formatNumber(r.dailyDemand, 2), mono: true },
          { label: s.leadDemand, value: formatNumber(r.leadTimeDemand, 2), mono: true },
          { label: s.averageStock, value: formatNumber(r.averageStock, 1), mono: true },
          { label: s.annualOrdering, value: money(r.annualOrdering), mono: true },
          { label: s.annualHolding, value: money(r.annualHolding), mono: true },
          { label: s.safetyHolding, value: money(r.safetyHolding), mono: true },
        ],
      },
      {
        kind: 'table',
        title: s.compare,
        columns: [s.orderSize, s.shareOfEoq, s.ordering, s.holding, s.total, s.extra],
        rows: r.table.map((row) => [
          whole(row.quantity),
          s.percent(formatNumber(row.share * 100, 0)),
          money(row.ordering),
          money(row.holding),
          money(row.total),
          // Adding zero turns -0 into 0 so the EOQ row never prints "-0.00".
          money(Math.max(0, row.total - r.totalCost) + 0),
        ]),
        numeric: [0, 1, 2, 3, 4, 5],
      },
    ],
  };
}
