import { ToolError } from '@/lib/errors';
import { formatFixed, formatNumber } from '@/lib/format';
import type { Readout } from '@/lib/readout';
import type { Inputs } from './options';
import { s } from './strings';

export type Tier = { from: number; rate: number };

export type TierLine = Tier & {
  /** Where the tier ends; Infinity for the last. */
  to: number;
  /** Sales the tier's rate was applied to. */
  counted: number;
  earned: number;
};

export type CommissionResult = {
  commission: number;
  total: number;
  /** Commission as a fraction of sales; 0 when there are no sales. */
  effectiveRate: number;
  lines: TierLine[];
};

const MAX_AMOUNT = 1e15;
const MAX_TIERS = 50;
const MAX_TEXT = 2000;
// An amount with optional thousands separators and decimals, a colon, then a rate.
const TIER_LINE = /^(\d{1,3}(?:,\d{3})+|\d+)(\.\d+)?\s*:\s*(\d+(?:\.\d+)?)\s*%?$/;

export function parseTiers(text: string): Tier[] {
  if (text.length > MAX_TEXT) throw new ToolError(s.tooLong);
  const tiers: Tier[] = [];
  const lines = text.split(/\r?\n/);
  for (const [index, raw] of lines.entries()) {
    const line = raw.trim();
    if (line === '') continue;
    const lineNumber = index + 1;
    const match = TIER_LINE.exec(line);
    if (!match) throw new ToolError(s.badLine(lineNumber, line));
    const from = Number((match[1] ?? '').replaceAll(',', '') + (match[2] ?? ''));
    const rate = Number(match[3]);
    if (!(rate <= 100)) throw new ToolError(s.badRate(lineNumber));
    if (from > MAX_AMOUNT) throw new ToolError(s.tooLarge);
    const previous = tiers.at(-1);
    if (previous && !(from > previous.from)) throw new ToolError(s.notAscending(lineNumber));
    tiers.push({ from, rate });
    if (tiers.length > MAX_TIERS) throw new ToolError(s.tooManyTiers);
  }
  if (tiers.length === 0) throw new ToolError(s.enterTiers);
  return tiers;
}

/** Each tier's rate on the part of sales that falls inside it. */
function marginal(sales: number, tiers: Tier[]): TierLine[] {
  return tiers.map((tier, index) => {
    const to = tiers[index + 1]?.from ?? Infinity;
    const counted = Math.min(Math.max(sales - tier.from, 0), to - tier.from);
    return { ...tier, to, counted, earned: (counted * tier.rate) / 100 };
  });
}

/** The rate of the highest tier reached, on all sales. */
function whole(sales: number, tiers: Tier[]): TierLine[] {
  let reached = -1;
  tiers.forEach((tier, index) => {
    if (sales >= tier.from) reached = index;
  });
  return tiers.map((tier, index) => {
    const to = tiers[index + 1]?.from ?? Infinity;
    const counted = index === reached ? sales : 0;
    return { ...tier, to, counted, earned: (counted * tier.rate) / 100 };
  });
}

export function calculateCommission(inputs: Inputs): CommissionResult {
  const { sales, basePay } = inputs;
  if (!(sales >= 0)) throw new ToolError(s.enterSales);
  if (!(basePay >= 0)) throw new ToolError(s.enterBasePay);
  if (sales > MAX_AMOUNT || basePay > MAX_AMOUNT) throw new ToolError(s.tooLarge);

  let lines: TierLine[];
  if (inputs.structure === 'flat') {
    if (!(inputs.rate >= 0 && inputs.rate <= 100)) throw new ToolError(s.enterRate);
    lines = whole(sales, [{ from: 0, rate: inputs.rate }]);
  } else {
    const tiers = parseTiers(inputs.tiers);
    lines = inputs.method === 'whole' ? whole(sales, tiers) : marginal(sales, tiers);
  }
  const commission = lines.reduce((sum, line) => sum + line.earned, 0);
  return {
    commission,
    total: commission + basePay,
    effectiveRate: sales > 0 ? commission / sales : 0,
    lines,
  };
}

export function commissionReadout(inputs: Inputs): Readout {
  const result = calculateCommission(inputs);
  const money = (value: number) => formatFixed(value, 2);
  const pct = (value: number) => s.percent(formatNumber(value, 2));
  const tiered = inputs.structure === 'tiered';
  const firstFrom = result.lines[0]?.from ?? 0;
  return {
    summary: { tone: 'ok', text: s.summary(money(result.total), money(result.commission)) },
    sections: [
      {
        kind: 'stats',
        stats: [
          { label: s.totalPay, value: money(result.total) },
          { label: s.commission, value: money(result.commission) },
          { label: s.base, value: money(inputs.basePay) },
          { label: s.effectiveRate, value: pct(result.effectiveRate * 100) },
        ],
      },
      ...(tiered && firstFrom > 0
        ? [{ kind: 'note' as const, tone: 'info' as const, text: s.belowFirst(money(firstFrom)) }]
        : []),
      ...(tiered && inputs.method === 'whole'
        ? [{ kind: 'note' as const, tone: 'warn' as const, text: s.wholeNote }]
        : []),
      ...(tiered
        ? [
            {
              kind: 'table' as const,
              title: s.breakdown,
              columns: [s.tierRange, s.tierRate, s.inTier, s.earned],
              rows: result.lines.map((line) => [
                line.to === Infinity
                  ? s.rangeFrom(money(line.from))
                  : s.rangeBetween(money(line.from), money(line.to)),
                pct(line.rate),
                money(line.counted),
                money(line.earned),
              ]),
              numeric: [1, 2, 3],
            },
          ]
        : []),
    ],
  };
}
