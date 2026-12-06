import { ToolError } from '@/lib/errors';
import { formatFixed, formatNumber } from '@/lib/format';
import type { Readout } from '@/lib/readout';
import type { Inputs } from './options';
import { s } from './strings';

export type TaxResult = { net: number; tax: number; gross: number };

const MAX_AMOUNT = 1e13;

/**
 * Works in whole cents so that net + tax is always exactly the gross shown. The rounded figure is
 * the tax when adding and the net when removing, as on an invoice or a till receipt.
 */
export function calculateTax(inputs: Inputs): TaxResult {
  const { direction, rate } = inputs;
  const amount = direction === 'add' ? inputs.net : inputs.gross;
  if (!(amount > 0)) throw new ToolError(s.enterAmount);
  if (amount > MAX_AMOUNT) throw new ToolError(s.tooLarge);
  if (!(rate >= 0 && rate <= 100)) throw new ToolError(s.enterRate);

  const cents = Math.round(amount * 100);
  if (direction === 'add') {
    const tax = Math.round((cents * rate) / 100);
    return { net: cents / 100, tax: tax / 100, gross: (cents + tax) / 100 };
  }
  const net = Math.round(cents / (1 + rate / 100));
  return { net: net / 100, tax: (cents - net) / 100, gross: cents / 100 };
}

export function taxReadout(inputs: Inputs): Readout {
  const result = calculateTax(inputs);
  const money = (value: number) => formatFixed(value, 2);
  const rate = s.percent(formatNumber(inputs.rate, 3));
  const shareOfGross = s.percent(formatNumber((inputs.rate / (100 + inputs.rate)) * 100, 2));
  const divisor = formatNumber(1 + inputs.rate / 100, 5);
  const adding = inputs.direction === 'add';
  return {
    summary: {
      tone: 'info',
      text: adding
        ? s.summaryAdd(money(result.net), rate, money(result.gross))
        : s.summaryRemove(money(result.gross), rate, money(result.net)),
    },
    sections: [
      {
        kind: 'stats',
        stats: [
          { label: s.net, value: money(result.net) },
          { label: s.tax, value: money(result.tax) },
          { label: s.gross, value: money(result.gross) },
        ],
      },
      {
        kind: 'rows',
        title: s.shares,
        rows: [
          { label: s.taxShareOfGross, value: shareOfGross, mono: true },
          { label: s.multiplier, value: s.multiplierValue(divisor), mono: true },
        ],
      },
      ...(!adding && inputs.rate > 0
        ? [
            {
              kind: 'note' as const,
              tone: 'info' as const,
              text: s.removeNote(rate, divisor, shareOfGross),
            },
          ]
        : []),
    ],
  };
}
