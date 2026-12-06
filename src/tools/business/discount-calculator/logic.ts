import { ToolError } from '@/lib/errors';
import { formatFixed, formatNumber } from '@/lib/format';
import type { Readout } from '@/lib/readout';
import type { Inputs } from './options';
import { s } from './strings';

export type Discount = { kind: 'percent' | 'amount'; value: number; text: string };

export type DiscountStep = Discount & { off: number; after: number };

export type DiscountResult = {
  price: number;
  final: number;
  saved: number;
  /** Saving as a fraction of the original price. */
  share: number;
  steps: DiscountStep[];
};

const MAX_AMOUNT = 1e13;
const MAX_DISCOUNTS = 20;
const MAX_TEXT = 400;
const ITEM = /^(\d+(?:\.\d+)?)\s*(%?)$/;

const cents = (value: number) => Math.round(value * 100) / 100;

export function parseDiscounts(text: string): Discount[] {
  if (text.length > MAX_TEXT) throw new ToolError(s.tooLong);
  // "1,500" would split into a discount of 1 and one of 500. A comma between a digit and exactly
  // three more is far likelier a thousands separator, so refuse it rather than guess.
  const grouped = /\d+,\d{3}(?![\d%.])/.exec(text);
  if (grouped) throw new ToolError(s.noSeparators(grouped[0]));
  const items = text
    .split(/[,;+\n]/)
    .map((item) => item.trim())
    .filter(Boolean);
  if (items.length === 0) throw new ToolError(s.enterDiscount);
  if (items.length > MAX_DISCOUNTS) throw new ToolError(s.tooMany);
  return items.map((item) => {
    const match = ITEM.exec(item);
    if (!match) throw new ToolError(s.notADiscount(item));
    const digits = match[1] ?? '';
    // "1,000" splits into "1" and "000"; a whole part with a leading zero gives that away.
    if (/^0\d/.test(digits)) throw new ToolError(s.noSeparators(item));
    const value = Number(digits);
    if (match[2] === '%') {
      if (value > 100) throw new ToolError(s.overHundred(item));
      return { kind: 'percent', value, text: item };
    }
    return { kind: 'amount', value, text: item };
  });
}

export function applyDiscounts({ price, discounts }: Inputs): DiscountResult {
  // Under half a cent rounds to nothing, and the share saved would be 0 / 0.
  if (!(Math.round(price * 100) > 0)) throw new ToolError(s.enterPrice);
  if (price > MAX_AMOUNT) throw new ToolError(s.tooLarge);
  const list = parseDiscounts(discounts);
  // Work in whole cents, as a till does: each discount is rounded to the cent as it is taken.
  let remaining = Math.round(price * 100);
  const steps: DiscountStep[] = [];
  for (const discount of list) {
    const off =
      discount.kind === 'percent'
        ? Math.round((remaining * discount.value) / 100)
        : Math.round(discount.value * 100);
    if (off > remaining) {
      throw new ToolError(s.overPrice(discount.text, formatFixed(remaining / 100, 2)));
    }
    remaining -= off;
    steps.push({ ...discount, off: off / 100, after: remaining / 100 });
  }
  const original = cents(price);
  const final = remaining / 100;
  return {
    price: original,
    final,
    saved: cents(original - final),
    share: (original - final) / original,
    steps,
  };
}

export function discountReadout(inputs: Inputs): Readout {
  const result = applyDiscounts(inputs);
  const money = (value: number) => formatFixed(value, 2);
  const pct = (value: number) => s.percent(formatNumber(value, 2));
  const percents = result.steps.filter((step) => step.kind === 'percent');
  const nominal = percents.reduce((sum, step) => sum + step.value, 0);
  const stacked = percents.length > 1 && percents.length === result.steps.length;
  return {
    summary: {
      tone: 'ok',
      text: s.summary(money(result.final), money(result.saved), pct(result.share * 100)),
    },
    sections: [
      {
        kind: 'stats',
        stats: [
          { label: s.finalPrice, value: money(result.final) },
          { label: s.saved, value: money(result.saved) },
          { label: s.totalOff, value: pct(result.share * 100) },
        ],
      },
      ...(stacked
        ? [
            {
              kind: 'note' as const,
              tone: 'info' as const,
              text: s.stackNote(pct(nominal), pct(result.share * 100)),
            },
          ]
        : []),
      ...(result.steps.length > 1
        ? [
            {
              kind: 'table' as const,
              title: s.steps,
              columns: [s.step, s.discount, s.amountOff, s.priceAfter],
              rows: result.steps.map((step, index) => [
                String(index + 1),
                step.kind === 'percent' ? pct(step.value) : money(step.value),
                money(step.off),
                money(step.after),
              ]),
              numeric: [0, 1, 2, 3],
            },
          ]
        : []),
    ],
  };
}
