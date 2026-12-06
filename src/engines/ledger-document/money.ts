import { ToolError } from '@/lib/errors';
import { s } from './strings';

/** Currencies the document tools offer, with their decimal places (ISO 4217). */
export const LEDGER_CURRENCIES = {
  USD: 2,
  EUR: 2,
  GBP: 2,
  INR: 2,
  CAD: 2,
  AUD: 2,
  NZD: 2,
  SGD: 2,
  ZAR: 2,
  CHF: 2,
  SEK: 2,
  NOK: 2,
  DKK: 2,
  MXN: 2,
  BRL: 2,
  AED: 2,
  CNY: 2,
  JPY: 0,
} as const;

export type LedgerCurrency = keyof typeof LEDGER_CURRENCIES;

/** Fifteen digits before the point: more than any real expense or invoice line. */
const MAX_DIGITS = 15;

/**
 * Reads a money amount as a whole number of the smallest unit (cents), exactly.
 * Grouping commas and spaces and a leading currency sign are ignored; a minus
 * sign (refunds, credits) is kept. More decimals than the currency has are an
 * error unless they are zeros: money is never rounded without asking.
 */
export function parseMoney(text: string, digits: number): bigint {
  const trimmed = text.trim();
  const spaced = trimmed
    .replace(/^[-−–]\s*/, '-')
    .replace(/^(-?)[$€£₹¥]/, '$1')
    .replace(/[\s_  ]/g, '');
  // A comma counts only as Western or Indian digit grouping; "12,50" or "1.000,00" is a decimal comma.
  const [wholeText = '', ...afterPoint] = spaced.replace(/^-/, '').split('.');
  const badComma =
    afterPoint.some((part) => part.includes(',')) ||
    (wholeText.includes(',') &&
      !/^\d{1,3}(,\d{3})+$/.test(wholeText) &&
      !/^\d{1,2}(,\d{2})*,\d{3}$/.test(wholeText));
  if (badComma) throw new ToolError(s.notAnAmount(trimmed), { detail: s.notAnAmountDetail });
  const cleaned = spaced.replace(/,/g, '');
  const match = /^(-)?(\d*)(?:\.(\d*))?$/.exec(cleaned);
  const whole = match?.[2] ?? '';
  const fraction = match?.[3] ?? '';
  if (!match || (whole === '' && fraction === '')) {
    throw new ToolError(s.notAnAmount(trimmed), { detail: s.notAnAmountDetail });
  }
  if (whole.replace(/^0+/, '').length > MAX_DIGITS) throw new ToolError(s.amountTooLarge(trimmed));
  if (/[1-9]/.test(fraction.slice(digits))) {
    throw new ToolError(s.tooManyDecimals(trimmed, digits));
  }
  const units = BigInt(`${whole || '0'}${fraction.slice(0, digits).padEnd(digits, '0')}`);
  return match[1] ? -units : units;
}

/** Formats a whole number of the smallest unit as 1,234.50 (or -1,234.50). */
export function formatMoney(minor: bigint, digits: number): string {
  const negative = minor < 0n;
  const text = (negative ? -minor : minor).toString().padStart(digits + 1, '0');
  const whole = text.slice(0, text.length - digits).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  const fraction = digits > 0 ? `.${text.slice(text.length - digits)}` : '';
  return `${negative ? '-' : ''}${whole}${fraction}`;
}

export function sumMoney(values: Iterable<bigint>): bigint {
  let total = 0n;
  for (const value of values) total += value;
  return total;
}

/** numerator / denominator rounded to the nearest whole, halves away from zero (commercial rounding). */
export function divideRounded(numerator: bigint, denominator: bigint): bigint {
  const negative = numerator < 0n !== denominator < 0n;
  const n = numerator < 0n ? -numerator : numerator;
  const d = denominator < 0n ? -denominator : denominator;
  const quotient = (n * 2n + d) / (d * 2n);
  return negative ? -quotient : quotient;
}

/** A percentage, exactly, as ten-thousandths of a percent: "7.25" is 72500n. */
export function parsePercent(text: string): bigint {
  const trimmed = text.trim().replace(/%$/, '').trim();
  const match = /^(\d{1,3})?(?:\.(\d{0,4}))?$/.exec(trimmed);
  if (!match || (match[1] === undefined && !match[2]) || trimmed === '') {
    throw new ToolError(s.notAPercent(text.trim()), { detail: s.notAPercentDetail });
  }
  const value = BigInt(`${match[1] ?? '0'}${(match[2] ?? '').padEnd(4, '0')}`);
  if (value > 1_000_000n) {
    throw new ToolError(s.notAPercent(text.trim()), { detail: s.notAPercentDetail });
  }
  return value;
}

/** `rate` (from parsePercent) of an amount, rounded to the smallest unit. */
export function percentOf(minor: bigint, rate: bigint): bigint {
  return divideRounded(minor * rate, 1_000_000n);
}

/** What `minutes` of work cost at `ratePerHour` (smallest units), rounded once. */
export function amountForMinutes(minutes: number, ratePerHour: bigint): bigint {
  return divideRounded(BigInt(Math.round(minutes)) * ratePerHour, 60n);
}
