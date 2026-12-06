import { ToolError } from '@/lib/errors';
import { s } from './strings';

/**
 * Most advertising metrics are one ratio with a fixed scale:
 *
 *   rate = numerator / denominator × scale
 *
 * CTR is clicks / impressions × 100, CPC is spend / clicks × 1, CPM is spend / impressions × 1000,
 * conversion rate is conversions / visitors × 100. Each calculator asks for two of the three and
 * solves for the third, so the algebra lives here once.
 */
export type RatioPart = 'rate' | 'numerator' | 'denominator';

export type RatioValues = { rate: number; numerator: number; denominator: number };

/** Largest figure accepted in or out; beyond it doubles stop printing as plain whole numbers. */
export const MAX_FIGURE = 1e15;

function check(value: number): void {
  if (!Number.isFinite(value)) throw new ToolError(s.notANumber);
  if (Math.abs(value) > MAX_FIGURE) throw new ToolError(s.tooLarge);
}

/**
 * Fills in the `unknown` part from the other two. The value given for `unknown` is ignored.
 * Validation of what each figure may be (positive, whole) is the caller's: it has the words.
 * Throws a `ToolError` when a known figure is not a number or too large, when the division
 * would be by zero, or when the answer is too large.
 */
export function solveRatio(unknown: RatioPart, known: RatioValues, scale: number): RatioValues {
  if (!(scale > 0) || !Number.isFinite(scale)) throw new RangeError('scale must be positive');
  const { rate, numerator, denominator } = known;
  let result: RatioValues;
  if (unknown === 'rate') {
    check(numerator);
    check(denominator);
    if (denominator === 0) throw new ToolError(s.cannotDivide);
    result = { rate: (numerator / denominator) * scale, numerator, denominator };
  } else if (unknown === 'numerator') {
    check(rate);
    check(denominator);
    result = { rate, numerator: (rate * denominator) / scale, denominator };
  } else {
    check(rate);
    check(numerator);
    if (rate === 0) throw new ToolError(s.cannotDivide);
    result = { rate, numerator, denominator: (numerator * scale) / rate };
  }
  check(result.rate);
  check(result.numerator);
  check(result.denominator);
  return result;
}

/**
 * The return on ad spend at which the profit on the sales covers the spend exactly, given the
 * share of revenue kept as profit before advertising (a fraction from 0 to 1, exclusive of 0).
 * A 25% margin breaks even at a ROAS of 4.
 */
export function breakEvenRoas(margin: number): number {
  check(margin);
  if (!(margin > 0)) throw new ToolError(s.cannotDivide);
  return 1 / margin;
}
