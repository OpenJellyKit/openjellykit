import { wholeToWords } from '@/engines/number-words';
import { ToolError } from '@/lib/errors';
import type { Readout } from '@/lib/readout';
import type { Options } from './options';
import { s } from './strings';

type Unit = { one: string; other: string };

export type Currency = {
  major: Unit;
  /** The smaller unit, absent for currencies without one in use (yen). */
  minor: Unit | null;
  /** Decimal places: 2 for cents, 0 for yen. */
  digits: number;
};

const dollar: Unit = { one: s.dollarOne, other: s.dollarOther };
const cent: Unit = { one: s.centOne, other: s.centOther };

export const CURRENCIES: Record<Options['currency'], Currency> = {
  USD: { major: dollar, minor: cent, digits: 2 },
  EUR: { major: { one: s.euroOne, other: s.euroOther }, minor: cent, digits: 2 },
  GBP: {
    major: { one: s.poundOne, other: s.poundOther },
    minor: { one: s.pennyOne, other: s.pennyOther },
    digits: 2,
  },
  INR: {
    major: { one: s.rupeeOne, other: s.rupeeOther },
    minor: { one: s.paisaOne, other: s.paisaOther },
    digits: 2,
  },
  CAD: { major: dollar, minor: cent, digits: 2 },
  AUD: { major: dollar, minor: cent, digits: 2 },
  NZD: { major: dollar, minor: cent, digits: 2 },
  SGD: { major: dollar, minor: cent, digits: 2 },
  ZAR: { major: { one: s.rand, other: s.rand }, minor: cent, digits: 2 },
  CHF: {
    major: { one: s.francOne, other: s.francOther },
    minor: { one: s.centimeOne, other: s.centimeOther },
    digits: 2,
  },
  AED: {
    major: { one: s.dirhamOne, other: s.dirhamOther },
    minor: { one: s.fils, other: s.fils },
    digits: 2,
  },
  JPY: { major: { one: s.yen, other: s.yen }, minor: null, digits: 0 },
  CNY: { major: { one: s.yuan, other: s.yuan }, minor: { one: s.fen, other: s.fen }, digits: 2 },
};

/** Fifteen digits is 999 trillion, or 9,999 crore crore: past any cheque or invoice. */
export const MAX_WHOLE_DIGITS = 15;

export type Amount = { whole: bigint; minor: bigint };

/**
 * Reads an amount written with digits for a currency with `digits` decimal
 * places. Grouping commas, spaces and a leading currency sign are ignored.
 * Extra decimal places are accepted only when they are zeros, because
 * rounding someone's cheque amount silently would be wrong.
 */
export function parseAmount(text: string, code: string, digits: number): Amount {
  const trimmed = text.trim();
  if (trimmed === '') throw new ToolError(s.enterAmount);
  const spaced = trimmed
    .replace(/^[$€£₹¥]|^[A-Z]{3}(?=[\s\d.,])/i, '')
    .replace(/[\s_  ]/g, '')
    .replace(/^[−–]/, '-');
  // A comma counts only as Western or Indian digit grouping; "12,50" or "1.000,00" is a decimal comma.
  const [wholeText = '', ...afterPoint] = spaced.replace(/^[+-]/, '').split('.');
  const badComma =
    afterPoint.some((part) => part.includes(',')) ||
    (wholeText.includes(',') &&
      !/^\d{1,3}(,\d{3})+$/.test(wholeText) &&
      !/^\d{1,2}(,\d{2})*,\d{3}$/.test(wholeText));
  if (badComma) throw new ToolError(s.notAnAmount(trimmed), { detail: s.notAnAmountDetail });
  const cleaned = spaced.replace(/,/g, '');
  const match = /^([+-])?(\d*)(?:\.(\d*))?$/.exec(cleaned);
  const wholeDigits = match?.[2] ?? '';
  const fraction = match?.[3] ?? '';
  if (!match || (wholeDigits === '' && fraction === '')) {
    throw new ToolError(s.notAnAmount(trimmed), { detail: s.notAnAmountDetail });
  }
  const significant = wholeDigits.replace(/^0+/, '');
  if (significant.length > MAX_WHOLE_DIGITS) throw new ToolError(s.tooLarge(MAX_WHOLE_DIGITS));
  const kept = fraction.slice(0, digits);
  if (/[1-9]/.test(fraction.slice(digits))) {
    throw new ToolError(digits === 0 ? s.noDecimals(code) : s.tooManyDecimals(code, digits));
  }
  const whole = BigInt(significant || '0');
  const minor = BigInt(kept.padEnd(digits, '0') || '0');
  if (match[1] === '-' && (whole > 0n || minor > 0n)) throw new ToolError(s.negative);
  return { whole, minor };
}

/** Indian numbering: crore (10⁷), lakh (10⁵), thousand, hundred. Above a crore, crores repeat. */
export function indianWords(value: bigint, and = false): string {
  if (value === 0n) return wholeToWords(0n);
  const parts: string[] = [];
  const crores = value / 10_000_000n;
  const rest = value % 10_000_000n;
  if (crores > 0n) parts.push(indianWords(crores, and), s.crore);
  const lakhs = rest / 100_000n;
  const thousands = (rest / 1000n) % 100n;
  const units = rest % 1000n;
  if (lakhs > 0n) parts.push(wholeToWords(lakhs), s.lakh);
  if (thousands > 0n) parts.push(wholeToWords(thousands), s.thousand);
  if (units > 0n) {
    if (and && units < 100n && parts.length > 0) parts.push(s.andWord);
    parts.push(wholeToWords(units, { and }));
  }
  return parts.join(' ');
}

/** Groups digits as 1,234,567 or, in Indian numbering, 12,34,567. */
export function groupDigits(digits: string, numbering: Options['numbering']): string {
  if (numbering === 'western' || digits.length <= 3) {
    return digits.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  }
  const head = digits.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ',');
  return `${head},${digits.slice(-3)}`;
}

function unitFor(count: bigint, unit: Unit): string {
  return count === 1n ? unit.one : unit.other;
}

export function applyCase(text: string, letterCase: Options['letterCase']): string {
  switch (letterCase) {
    case 'upper':
      return text.toUpperCase();
    case 'lower':
      return text.toLowerCase();
    case 'title':
      return text.replace(
        /(^|[\s-])(\p{L})/gu,
        (_, before: string, letter: string) => before + letter.toUpperCase(),
      );
    default:
      return text.charAt(0).toUpperCase() + text.slice(1);
  }
}

export type AmountWords = { words: string; figures: string };

export function amountInWords(options: Options): AmountWords {
  const currency = CURRENCIES[options.currency];
  const { whole, minor } = parseAmount(options.amount, options.currency, currency.digits);
  const spell = (value: bigint) =>
    options.numbering === 'indian'
      ? indianWords(value, options.and)
      : wholeToWords(value, { and: options.and });
  const major = spell(whole);
  let words: string;
  if (!currency.minor) {
    words = s.majorOnly(major, unitFor(whole, currency.major));
  } else if (options.style === 'fraction') {
    const numerator = minor.toString().padStart(currency.digits, '0');
    const denominator = `1${'0'.repeat(currency.digits)}`;
    words = s.majorAndFraction(major, `${numerator}/${denominator}`, currency.major.other);
  } else if (minor === 0n) {
    words = s.majorOnly(major, unitFor(whole, currency.major));
  } else {
    words = s.majorAndMinor(
      major,
      unitFor(whole, currency.major),
      spell(minor),
      unitFor(minor, currency.minor),
    );
  }
  if (options.only) words = s.withOnly(words);
  const grouped = groupDigits(whole.toString(), options.numbering);
  const decimals = currency.digits > 0 ? `.${minor.toString().padStart(currency.digits, '0')}` : '';
  return {
    words: applyCase(words, options.letterCase),
    figures: `${options.currency} ${grouped}${decimals}`,
  };
}

export function calculate(options: Options): Readout {
  const { words, figures } = amountInWords(options);
  return {
    summary: { tone: 'ok', text: words },
    sections: [
      {
        kind: 'rows',
        rows: [
          { label: s.inWords, value: words, copy: true },
          { label: s.inFigures, value: figures, mono: true, copy: true },
        ],
      },
    ],
  };
}
