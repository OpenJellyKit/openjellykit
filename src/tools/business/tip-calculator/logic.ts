import { ToolError } from '@/lib/errors';
import { formatFixed, formatNumber } from '@/lib/format';
import type { Readout } from '@/lib/readout';
import type { Inputs } from './options';
import { s } from './strings';

export type TipResult = {
  bill: number;
  tip: number;
  total: number;
  /** The tip the shares actually add up to, after any rounding up. */
  tipShare: number;
  /** What each person pays, smallest share first. Only two values ever occur. */
  shares: { amount: number; count: number }[];
  /** Added to the tip by rounding shares up; 0 when exact. */
  roundingExtra: number;
};

const MAX_AMOUNT = 1e12;

export function calculateTip({ bill, tipPercent, people, rounding }: Inputs): TipResult {
  // Under half a cent rounds to nothing, and the tip's share of the bill would be 0 / 0.
  if (!(Math.round(bill * 100) > 0)) throw new ToolError(s.enterBill);
  if (bill > MAX_AMOUNT) throw new ToolError(s.tooLarge);
  if (!(tipPercent >= 0 && tipPercent <= 100)) throw new ToolError(s.enterTip);
  if (!(Number.isInteger(people) && people >= 1 && people <= 100)) {
    throw new ToolError(s.enterPeople);
  }

  // Whole cents throughout, so the shares always add up to exactly what is paid.
  const billCents = Math.round(bill * 100);
  const tipCents = Math.round((billCents * tipPercent) / 100);
  const totalCents = billCents + tipCents;
  let shares: { amount: number; count: number }[];
  let paidCents: number;
  if (rounding === 'up') {
    const each = Math.ceil(totalCents / people / 100) * 100;
    shares = [{ amount: each / 100, count: people }];
    paidCents = each * people;
  } else {
    const low = Math.floor(totalCents / people);
    const remainder = totalCents - low * people;
    shares = [
      { amount: low / 100, count: people - remainder },
      { amount: (low + 1) / 100, count: remainder },
    ].filter((share) => share.count > 0);
    paidCents = totalCents;
  }
  return {
    bill: billCents / 100,
    tip: (paidCents - billCents) / 100,
    total: paidCents / 100,
    tipShare: (paidCents - billCents) / billCents,
    shares,
    roundingExtra: (paidCents - totalCents) / 100,
  };
}

export function tipReadout(inputs: Inputs): Readout {
  const result = calculateTip(inputs);
  const money = (value: number) => formatFixed(value, 2);
  const highest = result.shares.at(-1) ?? { amount: result.total, count: 1 };
  const lowest = result.shares[0] ?? highest;
  const split = inputs.people > 1;
  const notes: Readout['sections'] = [];
  if (result.shares.length > 1) {
    notes.push({
      kind: 'note',
      tone: 'info',
      text: s.unevenSplit(highest.count, money(highest.amount), lowest.count, money(lowest.amount)),
    });
  }
  if (result.roundingExtra > 0) {
    notes.push({ kind: 'note', tone: 'info', text: s.roundedNote(money(result.roundingExtra)) });
  }
  return {
    summary: {
      tone: 'ok',
      text: !split
        ? s.summaryOne(money(result.tip), money(result.total))
        : result.shares.length > 1
          ? s.summaryUneven(
              money(result.total),
              inputs.people,
              money(lowest.amount),
              money(highest.amount),
            )
          : s.summarySplit(inputs.people, money(highest.amount)),
    },
    sections: [
      {
        kind: 'stats',
        stats: [
          ...(split ? [{ label: s.perPerson, value: money(highest.amount) }] : []),
          { label: s.tip, value: money(result.tip) },
          { label: s.total, value: money(result.total) },
          ...(split ? [{ label: s.perPersonTip, value: money(result.tip / inputs.people) }] : []),
          {
            label: s.effectiveTip,
            value: s.percent(formatNumber(result.tipShare * 100, 2)),
          },
        ],
      },
      ...notes,
    ],
  };
}
