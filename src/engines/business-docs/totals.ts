import { ToolError } from '@/lib/errors';
import { abs, add, decToString, parseDec, pow10, roundDiv, ZERO, type Dec } from './decimal';
import { s } from './strings';

export type TaxMode = 'exclusive' | 'inclusive' | 'none';

/** One line as typed: every number is text, exactly as the person wrote it. */
export type LineInput = {
  quantity: string;
  unitPrice: string;
  /** Percentage off this line, 0 to 100. Blank is none. */
  discountPercent: string;
  /** Tax rate in percent, 0 to 100. Ignored when the tax mode is `none`. */
  taxPercent: string;
  /** The line's number as the person sees it, for messages. Default: its position, from 1. */
  lineNumber?: number;
};

export type TotalsInput = {
  /** ISO 4217 code; decides how many minor units (cents) the money has. */
  currency: string;
  taxMode: TaxMode;
  lines: readonly LineInput[];
  /** Money already received, in major units. Blank is none. */
  amountPaid?: string;
};

/** Money is in minor units (cents, pence, yen) of the document's currency. */
export type LineTotals = {
  /** Quantity as an exact decimal string. */
  quantity: string;
  /** Unit price as an exact decimal string, in major units (may carry more decimals than the currency). */
  unitPrice: string;
  discountPercent: string;
  taxPercent: string;
  /** Quantity × unit price, rounded to the currency's minor unit. */
  gross: bigint;
  discount: bigint;
  /** gross − discount: the line amount, in the same basis as the prices (with tax when inclusive). */
  amount: bigint;
};

export type TaxGroup = {
  /** The rate as an exact decimal string ("20", "7.25"). */
  rate: string;
  /** The amount the rate applies to, without tax. */
  base: bigint;
  tax: bigint;
};

export type Totals = {
  currency: string;
  /** Decimal places of the currency's minor unit (2 for USD, 0 for JPY, 3 for KWD). */
  digits: number;
  taxMode: TaxMode;
  lines: LineTotals[];
  /** Sum of the line grosses, before discounts. */
  subtotal: bigint;
  /** Sum of the line discounts. */
  discount: bigint;
  /** subtotal − discount, in the basis of the prices. */
  net: bigint;
  /** One entry per distinct rate, lowest rate first. Empty when the mode is `none`. */
  taxes: TaxGroup[];
  tax: bigint;
  /** What the customer pays in all. */
  total: bigint;
  paid: bigint;
  /** total − paid. */
  balance: bigint;
  /** Sum of the quantities, exactly. */
  totalQuantity: string;
  /** True when some line has a discount. */
  anyDiscount: boolean;
};

export const MAX_LINES = 200;
/** Amounts are kept below a trillion major units, far inside what any display can show exactly. */
const LIMIT_MAJOR_DIGITS = 12;
const MONEY_SCALE = 6;
const QUANTITY_SCALE = 6;
const PERCENT_SCALE = 4;

/** Decimal places of a currency's minor unit, from the browser's own currency data. */
export function currencyDigits(code: string): number {
  return new Intl.NumberFormat('en', {
    style: 'currency',
    currency: normalCurrency(code),
  }).resolvedOptions().maximumFractionDigits!;
}

/** Upper-cases and checks a currency code; throws a readable error when it is not one. */
export function normalCurrency(code: string): string {
  const upper = code.trim().toUpperCase();
  if (!/^[A-Z]{3}$/.test(upper)) throw new ToolError(s.badCurrency(code.trim()));
  return upper;
}

type NumberRule = {
  what: string;
  scale: number;
  /** Digits before the decimal point; with `scale`, at most 15 so every value displays exactly. */
  intDigits: number;
  negative: boolean;
  atMostHundred?: boolean;
};

function readNumber(text: string, rule: NumberRule, line?: number): Dec {
  const detail = line === undefined ? undefined : s.onLine(line);
  const result = parseDec(text, rule.scale, rule.intDigits);
  if (!result.ok) {
    const message =
      result.reason === 'decimals'
        ? s.tooManyDecimals(rule.what, rule.scale)
        : result.reason === 'long'
          ? s.tooLong(rule.what)
          : s.notANumber(rule.what, text.trim());
    throw new ToolError(message, { detail });
  }
  const value = result.value;
  if (!rule.negative && value.units < 0n) throw new ToolError(s.negative(rule.what), { detail });
  if (rule.atMostHundred && value.units > 100n * pow10(value.scale)) {
    throw new ToolError(s.overHundred(rule.what), { detail });
  }
  return value;
}

/** value × (num / den) in minor units, rounded half away from zero. */
function scaleRound(units: bigint, num: bigint, den: bigint): bigint {
  return roundDiv(units * num, den);
}

/**
 * Works out every line and the document totals with exact decimal arithmetic.
 *
 * Each line is rounded to the minor unit once (quantity × price, then the
 * discount). Tax is worked out once per rate on the sum of that rate's lines,
 * as VAT and GST rules generally ask, so a hundred small lines do not
 * accumulate a hundred roundings. With inclusive prices the tax is the part
 * of the amount that is tax: amount × rate / (100 + rate).
 */
export function computeTotals(input: TotalsInput): Totals {
  const currency = normalCurrency(input.currency);
  const digits = currencyDigits(currency);
  if (input.lines.length > MAX_LINES) throw new ToolError(s.tooManyLines(MAX_LINES));
  const minorPerMajor = pow10(digits);
  const limit = pow10(LIMIT_MAJOR_DIGITS + digits);
  const check = (value: bigint): bigint => {
    if (abs(value) >= limit) throw new ToolError(s.tooLarge);
    return value;
  };

  const lines: LineTotals[] = [];
  const byRate = new Map<string, { rate: Dec; amount: bigint }>();
  let subtotal = 0n;
  let discount = 0n;
  let totalQuantity = ZERO;
  let anyDiscount = false;

  input.lines.forEach((line, index) => {
    const at = line.lineNumber ?? index + 1;
    const quantity = readNumber(
      line.quantity,
      { what: s.quantity, scale: QUANTITY_SCALE, intDigits: 9, negative: true },
      at,
    );
    const price = readNumber(
      line.unitPrice,
      { what: s.unitPrice, scale: MONEY_SCALE, intDigits: 9, negative: true },
      at,
    );
    const off = readNumber(
      line.discountPercent,
      {
        what: s.discount,
        scale: PERCENT_SCALE,
        intDigits: 3,
        negative: false,
        atMostHundred: true,
      },
      at,
    );
    const rate =
      input.taxMode === 'none'
        ? ZERO
        : readNumber(
            line.taxPercent,
            {
              what: s.tax,
              scale: PERCENT_SCALE,
              intDigits: 3,
              negative: false,
              atMostHundred: true,
            },
            at,
          );

    const gross = check(
      scaleRound(quantity.units * price.units, minorPerMajor, pow10(quantity.scale + price.scale)),
    );
    const lineDiscount = scaleRound(gross, off.units, 100n * pow10(off.scale));
    const amount = gross - lineDiscount;
    if (off.units !== 0n) anyDiscount = true;

    subtotal = check(subtotal + gross);
    discount = check(discount + lineDiscount);
    totalQuantity = add(totalQuantity, quantity);

    const key = decToString(rate);
    const group = byRate.get(key);
    if (group) group.amount = check(group.amount + amount);
    else byRate.set(key, { rate, amount });

    lines.push({
      quantity: decToString(quantity),
      unitPrice: decToString(price),
      discountPercent: decToString(off),
      taxPercent: decToString(rate),
      gross,
      discount: lineDiscount,
      amount,
    });
  });

  const net = subtotal - discount;
  const taxes: TaxGroup[] = [];
  if (input.taxMode !== 'none') {
    const ordered = [...byRate.entries()].sort(([, a], [, b]) => compareDec(a.rate, b.rate));
    for (const [key, { rate, amount }] of ordered) {
      const hundred = 100n * pow10(rate.scale);
      const tax =
        input.taxMode === 'exclusive'
          ? scaleRound(amount, rate.units, hundred)
          : scaleRound(amount, rate.units, hundred + rate.units);
      taxes.push({ rate: key, base: input.taxMode === 'exclusive' ? amount : amount - tax, tax });
    }
  }
  const tax = taxes.reduce((sum, group) => sum + group.tax, 0n);
  const total = check(input.taxMode === 'exclusive' ? net + tax : net);

  const paidDec = readNumber(input.amountPaid ?? '', {
    what: s.amountPaid,
    scale: MONEY_SCALE,
    intDigits: LIMIT_MAJOR_DIGITS,
    negative: false,
  });
  const paid = check(scaleRound(paidDec.units, minorPerMajor, pow10(paidDec.scale)));

  return {
    currency,
    digits,
    taxMode: input.taxMode,
    lines,
    subtotal,
    discount,
    net,
    taxes,
    tax,
    total,
    paid,
    balance: total - paid,
    totalQuantity: decToString(totalQuantity),
    anyDiscount,
  };
}

function compareDec(a: Dec, b: Dec): number {
  const scale = Math.max(a.scale, b.scale);
  const x = a.units * pow10(scale - a.scale);
  const y = b.units * pow10(scale - b.scale);
  return x < y ? -1 : x > y ? 1 : 0;
}

/**
 * Money in minor units, written the local way for the currency: 123456n in
 * USD is "$1,234.56" in English. Exact below the engine's limit, where every
 * amount fits a double digit for digit.
 */
export function formatMoney(minor: bigint, currency: string, locale?: string): string {
  const code = normalCurrency(currency);
  const digits = currencyDigits(code);
  return new Intl.NumberFormat(locale, { style: 'currency', currency: code }).format(
    Number(decToString({ units: minor, scale: digits })),
  );
}

/**
 * A unit price in major units, which may carry more decimals than the
 * currency ("0.125" stays $0.125); never fewer than the currency's own.
 */
export function formatUnitPrice(price: string, currency: string, locale?: string): string {
  const code = normalCurrency(currency);
  const digits = currencyDigits(code);
  return new Intl.NumberFormat(locale, {
    style: 'currency',
    currency: code,
    minimumFractionDigits: digits,
    maximumFractionDigits: Math.max(digits, MONEY_SCALE),
  }).format(Number(price));
}

/**
 * A quantity or rate, written the local way with up to six decimals: "1,250.5".
 * The decimal string goes to Intl as it is, which formats it exactly: a total
 * of many large quantities can carry more digits than a double holds.
 */
export function formatQuantity(value: string, locale?: string): string {
  return new Intl.NumberFormat(locale, { maximumFractionDigits: QUANTITY_SCALE }).format(
    value as `${number}`,
  );
}
