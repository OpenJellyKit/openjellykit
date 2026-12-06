import { ToolError } from '@/lib/errors';
import { MAX_CANVAS_SIDE } from '@/lib/files';
import type { DateOrder } from './options';
import { s } from './strings';

/*
 * Turns the text OCR read off a receipt into a first draft of its figures.
 *
 * Everything here is a heuristic over imperfect text, so every value keeps the
 * line it came from, and nothing is filled in that the text does not show: a
 * field with no evidence stays empty rather than guessed.
 */

export type FieldKey =
  'merchant' | 'date' | 'currency' | 'subtotal' | 'tax' | 'tip' | 'total' | 'payment';

export const FIELD_KEYS: readonly FieldKey[] = [
  'merchant',
  'date',
  'currency',
  'subtotal',
  'tax',
  'tip',
  'total',
  'payment',
];

export const FIELD_LABELS: Readonly<Record<FieldKey, string>> = {
  merchant: s.merchant,
  date: s.date,
  currency: s.currency,
  subtotal: s.subtotal,
  tax: s.tax,
  tip: s.tip,
  total: s.total,
  payment: s.payment,
};

/** Where a value came from: 1-based line numbers of the recognised text, and those lines. */
export type Source = { lines: number[]; text: string };

export type Extracted = { value: string; source: Source };

export type DateReading = {
  /** The date as YYYY-MM-DD. */
  iso: string;
  /** How the digits were read: year first, day first, month first, or with the month named. */
  order: 'ymd' | 'dmy' | 'mdy' | 'named';
  /** True when day and month could each be the other; `alternative` is the other reading. */
  ambiguous: boolean;
  alternative: string | null;
  source: Source;
};

export type LineItem = {
  description: string;
  quantity: string;
  /** A plain decimal with a dot and two places, negative for a discount: "-1.50". */
  amount: string;
  source: Source;
};

export type TaxLine = { label: string; amount: string; source: Source };

export type Check =
  | { kind: 'totals'; ok: boolean; expected: string; total: string }
  | { kind: 'items'; ok: boolean; sum: string; against: 'subtotal' | 'total'; value: string };

/** What the printed total holds besides the subtotal and tax, as far as the lines show. */
export type CheckBasis = {
  /** Rounding lines printed above the total, in cents. */
  adjustment: number;
  /** False when the tip is printed below the total, which then does not include it. */
  tipInTotal: boolean;
};

export type ReceiptDraft = {
  /** False when the text shows no amounts or totals worth reading: every field is then empty. */
  looksLikeReceipt: boolean;
  fields: Record<FieldKey, Extracted | null>;
  date: DateReading | null;
  taxLines: TaxLine[];
  items: LineItem[];
  checks: Check[];
  basis: CheckBasis;
};

export type ParseOptions = { dateOrder: DateOrder };

/** Recognised text beyond this is not a receipt; parsing stops there rather than slow down. */
export const MAX_TEXT_CHARS = 200_000;
const MAX_LINE_CHARS = 400;

// ---------------------------------------------------------------------------
// Amounts

type Amount = { cents: number; start: number; end: number; symbol: string | null };

/*
 * A money amount with exactly two decimals, as receipts print them: "12.50",
 * "$12.50", "1,234.56", "1.234,56", "12,50 €", "-1.00", "1.00-", "(1.00)".
 * OCR damage is allowed for: an "S" read for a dollar sign and a space either
 * side of the decimal point. No lookbehind (Safari before 16.4 lacks it): what
 * comes before a match is checked in code.
 */
const AMOUNT =
  /(\()?(-)?((?:[$€£¥₹]|S(?=\s?\d)|USD|EUR|GBP|CAD|AUD|NZD|CHF)\s?)?(-)?(\d{1,3}(?:[,.']\d{3})+|\d+)\s?([.,])\s?(\d{2})(?!\d)(-|\))?/gu;

const OCR_DIGITS: Readonly<Record<string, string>> = {
  O: '0',
  o: '0',
  I: '1',
  l: '1',
  '|': '1',
};
const isDigit = (char: string | undefined) => char !== undefined && char >= '0' && char <= '9';
const isLetter = (char: string | undefined) => char !== undefined && /\p{L}/u.test(char);

/**
 * Repairs letters OCR reads for digits when they sit against a digit: "1O.5O"
 * becomes "10.50". One character for one, so positions in the line still hold.
 */
export function repairDigits(line: string): string {
  const chars = [...line];
  const out = chars.slice();
  for (let i = 0; i < chars.length; i += 1) {
    const digit = Object.hasOwn(OCR_DIGITS, chars[i] ?? '')
      ? OCR_DIGITS[chars[i] ?? '']
      : undefined;
    if (digit === undefined) continue;
    const before = chars[i - 1];
    const after = chars[i + 1];
    const beforeSep = (before === '.' || before === ',') && isDigit(chars[i - 2]);
    const afterSep = (after === '.' || after === ',') && isDigit(chars[i + 2]);
    if (isDigit(before) || isDigit(after) || beforeSep || afterSep) out[i] = digit;
  }
  return out.join('');
}

/** Every amount on one line, left to right. */
export function findAmounts(line: string): Amount[] {
  const text = repairDigits(line);
  const found: Amount[] = [];
  const pattern = new RegExp(AMOUNT.source, AMOUNT.flags);
  for (let match = pattern.exec(text); match; match = pattern.exec(text)) {
    const start = match.index;
    const end = start + match[0].length;
    const before = text[start - 1];
    const rest = text.slice(end);
    const [, open, minusBefore, symbolText, minusAfter, whole = '', , decimals = ''] = match;
    const close = match[8];
    // Part of a longer number, a date ("14.03.26"), a time or a percentage; or the
    // "S" taken for a dollar sign is the end of a word ("ITEMS 3.00").
    const inside =
      isDigit(before) ||
      ((before === '.' || before === ',' || before === '/' || before === ':') &&
        isDigit(text[start - 2])) ||
      /^\s?%/.test(rest) ||
      /^[.,/:-]\d/.test(rest) ||
      (isLetter(before) && isLetter(match[0][0]));
    if (inside) {
      pattern.lastIndex = start + 1;
      continue;
    }
    const negative =
      Boolean(minusBefore) ||
      Boolean(minusAfter) ||
      close === '-' ||
      Boolean(open && close === ')');
    const units = Number(whole.replace(/[,.']/g, ''));
    const cents = units * 100 + Number(decimals);
    if (!Number.isSafeInteger(cents)) continue;
    const symbol = symbolText?.trim() ?? null;
    found.push({
      cents: negative ? -cents : cents,
      start,
      end,
      symbol: symbol === 'S' ? '$' : symbol,
    });
  }
  return found;
}

/** Cents as a plain decimal: 1250 is "12.50", -100 is "-1.00". */
export function formatCents(cents: number): string {
  const sign = cents < 0 ? '-' : '';
  const abs = Math.abs(cents);
  return `${sign}${Math.floor(abs / 100)}.${String(abs % 100).padStart(2, '0')}`;
}

/** A typed amount back to cents, accepting what `findAmounts` accepts; null if it is not one. */
export function parseAmount(text: string): number | null {
  const trimmed = text.trim();
  if (!trimmed) return null;
  const amounts = findAmounts(trimmed);
  const only = amounts[0];
  if (amounts.length !== 1 || !only) return null;
  const outside = trimmed.slice(0, only.start) + trimmed.slice(only.end);
  return /^[\s$€£¥₹]*$/u.test(outside) ? only.cents : null;
}

// ---------------------------------------------------------------------------
// Lines and their roles

type Role =
  'item' | 'subtotal' | 'tax' | 'taxTotal' | 'tip' | 'rounding' | 'total' | 'tender' | 'ignore';

type Entry = {
  lines: number[];
  text: string;
  /** The words before the amount, tidied. */
  label: string;
  amount: Amount;
  /** How many amounts the line with the figure carries: more than one is a row of a table. */
  count: number;
  role: Role;
};

/** Upper case, with the digits OCR reads for letters turned back: "T0TAL" is "TOTAL". */
export function keywordText(label: string): string {
  return label
    .toUpperCase()
    .replace(/0/g, 'O')
    .replace(/[1|!]/g, 'I')
    .replace(/5/g, 'S')
    .replace(/\s+/g, ' ');
}

const TOTAL_WORD = /\bTOTA[LI]\b|\bTOTA[LI](?=[A-Z])|GRAND ?TOTA/;
const TAX_WORD =
  /\b(?:SALES ?)?TAX\b|\bVAT\b|\bGST\b|\bHST\b|\bPST\b|\bQST\b|\bMWST\b|\bIVA\b|\bTVA\b/;
const TENDER_WORD =
  /\bCHANGE\b|TENDER|CASH ?BACK|\bPAID\b|\bPAYMENT\b|\bRECEIVED\b|^\s*CASH\b|\bVISA\b|MASTER ?CARD|\bAMEX\b|AMERICAN EXPRESS|\bDISCOVER\b|\bMAESTRO\b|\bDEBIT\b|\bCREDIT\b|\bCARD\b|APPLE ?PAY|GOOGLE ?PAY/;

/*
 * Cash rounding is decided after everything else, and only for a line that would
 * otherwise be an item (see `lineRole`): a total, subtotal, tax or tender line is never
 * taken for rounding, whatever words it holds, so the rule cannot lose one of those.
 *
 * A rounding line is one whose label, less a sign, currency mark or colon at either end,
 * is nothing but the rounding words ("Rounding", "Rounded", "Round off", "Rounding adj.",
 * "Bill rounding"), so that a product whose name starts with them ("ROUNDUP WEED KILLER",
 * "Rounded spoon", "Round up jar") stays an item; and whose amount is at most
 * MAX_ROUNDING_CENTS either way.
 *
 * Not covered, on purpose: currencies rounded to 5 or 10 whole units, which print no
 * decimals (amounts without two decimals are not read at all); a rounding line printed
 * below the total, which the checks leave out; "CASH ROUNDING", read as a tender by the
 * earlier rules and so left alone.
 */
export const ROUNDING_LABELS: readonly string[] = [
  'ROUNDING',
  'ROUNDED',
  'ROUND OFF',
  'ROUND UP',
  'ROUND DOWN',
  'BILL ROUNDING',
  'ROUNDING ADJ',
  'ROUNDING ADJUSTMENT',
  'ROUNDING AMOUNT',
  'ROUNDING AMT',
  'ROUNDING DIFF',
  'ROUNDING DIFFERENCE',
];

/**
 * The most a rounding line can move a total, in cents: half of a whole unit, which covers
 * cash rounded to the nearest 0.05, 0.10, 0.50 or 1.00.
 */
export const MAX_ROUNDING_CENTS = 50;

function isRounding(label: string, cents: number): boolean {
  const words = keywordText(label)
    .replace(/^[\s+\-–—$€£¥₹:]+|[\s+\-–—$€£¥₹:.]+$/gu, '')
    .replace(/\s+/g, ' ');
  return ROUNDING_LABELS.includes(words) && Math.abs(cents) <= MAX_ROUNDING_CENTS;
}

/** What a line with an amount is, from the words before the amount. */
export function classify(label: string): Role {
  // "TAX1", "VAT2": the digit numbers the rate; apart, it cannot be read as an I ("TAXI").
  const k = keywordText(label.replace(/\b(TAX|VAT|GST|HST|PST|QST)(?=\d)/gi, '$1 '));
  if (/SAVINGS|SAVED|\bPOINTS\b|REWARD|TAXABLE|\bBALANCE\b(?! ?DUE)/.test(k)) return 'ignore';
  // "TOTAL DISCOUNT", "COUPONS TOTAL": money taken off, not the total.
  if (TOTAL_WORD.test(k) && /DISCOUNT|COUPON/.test(k) && !/AFTER|LESS|\bNET\b/.test(k)) {
    return 'ignore';
  }
  if (/(?:TOTA[LI]|BALANCE|AMOUNT) ?DUE\b/.test(k)) return 'total';
  if (TENDER_WORD.test(k)) return 'tender';
  if (TOTAL_WORD.test(k) && /\bITEMS?\b|\bQTY\b|\bCOUNT\b|\bUNITS\b/.test(k)) return 'ignore';
  if (/SUB ?-? ?TOTA[LI]|\bNET ?(?:TOTA[LI]|AMOUNT|SALES)\b|TOTA[LI] ?NET\b/.test(k)) {
    return 'subtotal';
  }
  if (TOTAL_WORD.test(k) && /\bEXCL|BEFORE ?TAX|PRE-? ?TAX/.test(k)) return 'subtotal';
  if (/\bTIP\b|GRATUITY|SERVICE ?CHARGE/.test(k)) return 'tip';
  // "GST INCLUDED IN TOTAL", "TOTAL INCLUDES VAT": the tax inside the total, not the total.
  // "GST INCL. TOTAL" abbreviates "the total including GST", and stays the total.
  if (
    TAX_WORD.test(k) &&
    TOTAL_WORD.test(k) &&
    ((k.search(TAX_WORD) < k.search(TOTAL_WORD) && !/\bINCL\b/.test(k)) || /INCLUDES/.test(k))
  ) {
    return 'taxTotal';
  }
  if (TOTAL_WORD.test(k) && /\bINCL/.test(k)) return 'total';
  if (TAX_WORD.test(k)) return TOTAL_WORD.test(k) ? 'taxTotal' : 'tax';
  if (TOTAL_WORD.test(k)) return 'total';
  return 'item';
}

function tidyLabel(text: string): string {
  return (
    text
      // Leader dots and rules between a description and its price.
      .replace(/[.\-_·•…:]{3,}/g, ' ')
      .replace(/\s+/g, ' ')
      .replace(/^[\s\-–—:*#|]+|[\s\-–—:*#|$€£@]+$/gu, '')
      .trim()
  );
}

const letters = (text: string) => (text.match(/\p{L}/gu) ?? []).length;

type Line = {
  number: number;
  text: string;
  amount: Amount | null;
  count: number;
  label: string;
};

function readLines(text: string): Line[] {
  return text
    .slice(0, MAX_TEXT_CHARS)
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((raw, index) => {
      const lineText = raw.slice(0, MAX_LINE_CHARS).replace(/\s+/g, ' ').trim();
      // The last amount on a line is its price: "2 @ 3.00 6.00", "1.25 lb @ 2.99/lb 3.74".
      const amounts = findAmounts(lineText);
      const amount = amounts.at(-1) ?? null;
      const label = tidyLabel(amount ? lineText.slice(0, amount.start) : lineText);
      return { number: index + 1, text: lineText, amount, count: amounts.length, label };
    })
    .filter((line) => line.text !== '');
}

const amountOnly = (line: Line | undefined) =>
  line !== undefined && line.amount !== null && letters(line.label) === 0;
const labelOnly = (line: Line | undefined) =>
  line !== undefined && line.amount === null && letters(line.label) >= 2;

function makeEntry(
  lines: number[],
  text: string,
  label: string,
  amount: Amount,
  count: number,
): Entry {
  return {
    lines,
    text,
    label,
    amount,
    count,
    role: lineRole(label, amount.cents),
  };
}

/** The role of one line of text, read as the parser reads it; null when it has no amount. */
export function roleOfLine(text: string, options = { rounding: true }): Role | null {
  const line = readLines(text)[0];
  return line?.amount ? lineRole(line.label, line.amount.cents, options) : null;
}

/**
 * The role of a line from its label and amount: the classifier's, and then, only for a
 * line it reads as an item, cash rounding where the line is one (see ROUNDING_LABELS).
 * `rounding: false` is the classifier alone, for tests that compare the two.
 */
export function lineRole(label: string, cents: number, options = { rounding: true }): Role {
  if (letters(label) < 2) return 'ignore';
  const role = classify(label);
  return options.rounding && role === 'item' && isRounding(label, cents) ? 'rounding' : role;
}

/**
 * Pairs each amount with its words. Most lines carry both. OCR sometimes reads
 * a column at a time, giving a run of descriptions and then a run of prices,
 * or puts a total's figure on the line under its word: those are paired up in
 * order, the last descriptions taking the prices.
 */
function pairEntries(lines: Line[]): Entry[] {
  const entries: Entry[] = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (!line) break;
    if (!labelOnly(line)) {
      if (line.amount) {
        entries.push(makeEntry([line.number], line.text, line.label, line.amount, line.count));
      }
      i += 1;
      continue;
    }
    let labelsEnd = i;
    while (labelOnly(lines[labelsEnd])) labelsEnd += 1;
    let amountsEnd = labelsEnd;
    while (amountOnly(lines[amountsEnd])) amountsEnd += 1;
    const amountCount = amountsEnd - labelsEnd;
    if (amountCount > 0 && amountCount <= labelsEnd - i) {
      const firstPaired = labelsEnd - amountCount;
      for (let k = 0; k < amountCount; k += 1) {
        const labelLine = lines[firstPaired + k];
        const amountLine = lines[labelsEnd + k];
        if (!labelLine || !amountLine?.amount) continue;
        entries.push(
          makeEntry(
            [labelLine.number, amountLine.number],
            s.joinedLines(labelLine.text, amountLine.text),
            labelLine.label,
            amountLine.amount,
            amountLine.count,
          ),
        );
      }
      i = amountsEnd;
    } else {
      i = labelsEnd;
    }
  }
  return entries;
}

// ---------------------------------------------------------------------------
// Dates

const MONTHS = [
  'january',
  'february',
  'march',
  'april',
  'may',
  'june',
  'july',
  'august',
  'september',
  'october',
  'november',
  'december',
];

function monthNumber(word: string): number | null {
  const lower = word.toLowerCase().replace(/\.$/, '');
  if (lower.length < 3) return null;
  const index = MONTHS.findIndex(
    (name) => name.startsWith(lower) || (lower === 'sept' && name === 'september'),
  );
  return index === -1 ? null : index + 1;
}

function fullYear(text: string): number {
  const value = Number(text);
  if (text.length !== 2) return value;
  return value < 70 ? 2000 + value : 1900 + value;
}

function validDate(year: number, month: number, day: number): string | null {
  if (year < 1990 || year > 2100 || month < 1 || month > 12 || day < 1) return null;
  const days = new Date(Date.UTC(year, month, 0)).getUTCDate();
  if (day > days) return null;
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

type DateCandidate = Omit<DateReading, 'source'>;

const ISO_DATE = /\b(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})\b/g;
const NUMERIC_DATE = /\b(\d{1,2})[-/.](\d{1,2})[-/.](\d{4}|\d{2})\b/g;
const DAY_MONTH_NAME =
  /\b(\d{1,2})(?:st|nd|rd|th)?[\s.\-/]*([A-Za-z]{3,9}\.?)[\s.\-/,]*(\d{4}|\d{2})\b/g;
const MONTH_NAME_DAY =
  /\b([A-Za-z]{3,9}\.?)[\s.\-/]*(\d{1,2})(?:st|nd|rd|th)?,?[\s.\-/]*(\d{4}|\d{2})\b/g;

/** The dates written in one line, ambiguous ones read in the `prefer` order. */
export function datesIn(line: string, prefer: 'dmy' | 'mdy'): DateCandidate[] {
  const found: DateCandidate[] = [];
  for (const m of line.matchAll(ISO_DATE)) {
    const iso = validDate(Number(m[1]), Number(m[2]), Number(m[3]));
    if (iso) found.push({ iso, order: 'ymd', ambiguous: false, alternative: null });
  }
  for (const m of line.matchAll(NUMERIC_DATE)) {
    const first = Number(m[1]);
    const second = Number(m[2]);
    const year = fullYear(m[3] ?? '');
    const dmy = validDate(year, second, first);
    const mdy = validDate(year, first, second);
    if (dmy && mdy && dmy !== mdy) {
      found.push({
        iso: prefer === 'dmy' ? dmy : mdy,
        order: prefer,
        ambiguous: true,
        alternative: prefer === 'dmy' ? mdy : dmy,
      });
    } else if (dmy) {
      found.push({ iso: dmy, order: 'dmy', ambiguous: false, alternative: null });
    } else if (mdy) {
      found.push({ iso: mdy, order: 'mdy', ambiguous: false, alternative: null });
    }
  }
  for (const m of line.matchAll(DAY_MONTH_NAME)) {
    const month = monthNumber(m[2] ?? '');
    const iso = month ? validDate(fullYear(m[3] ?? ''), month, Number(m[1])) : null;
    if (iso) found.push({ iso, order: 'named', ambiguous: false, alternative: null });
  }
  for (const m of line.matchAll(MONTH_NAME_DAY)) {
    const month = monthNumber(m[1] ?? '');
    const iso = month ? validDate(fullYear(m[3] ?? ''), month, Number(m[2])) : null;
    if (iso) found.push({ iso, order: 'named', ambiguous: false, alternative: null });
  }
  return found;
}

const DAY_FIRST_CURRENCIES = new Set(['€', '£', '₹', 'EUR', 'GBP', 'INR', 'AUD', 'NZD', 'CHF']);

function findDate(lines: Line[], order: DateOrder, currency: string | null): DateReading | null {
  // With no order chosen, a date that can only be read one way settles it for the others;
  // failing that, the currency hints at the local custom; failing that, month first.
  let prefer: 'dmy' | 'mdy' = order === 'auto' ? 'mdy' : order;
  if (order === 'auto') {
    let settled: 'dmy' | 'mdy' | null = null;
    for (const line of lines) {
      for (const date of datesIn(line.text, 'mdy')) {
        if (!date.ambiguous && (date.order === 'dmy' || date.order === 'mdy')) {
          settled ??= date.order;
        }
      }
    }
    if (settled) prefer = settled;
    else if (currency && DAY_FIRST_CURRENCIES.has(currency)) prefer = 'dmy';
  }
  let first: DateReading | null = null;
  for (const line of lines) {
    const date = datesIn(line.text, prefer)[0];
    if (!date) continue;
    const reading = { ...date, source: { lines: [line.number], text: line.text } };
    // A line that says it is the date wins over a date printed elsewhere (a "best before").
    if (/\bDATE\b/.test(keywordText(line.text))) return reading;
    first ??= reading;
  }
  return first;
}

// ---------------------------------------------------------------------------
// Merchant, currency, payment

const NOT_A_NAME =
  /^(?:WELCOME|RECEIPT|SALES RECEIPT|CUSTOMER COPY|MERCHANT COPY|TAX INVOICE|INVOICE|THANK|ORDER|TABLE|SERVER|CASHIER|STORE|TEL|PHONE|FAX|WWW|HTTP|DATE|TIME)\b/;

function findMerchant(lines: Line[], before: number): Extracted | null {
  for (const line of lines.slice(0, 6)) {
    if (line.number >= before) break;
    const text = line.text.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}.)!']+$/gu, '').trim();
    const count = letters(text);
    if (count < 3 || count / Math.max(1, text.replace(/\s/g, '').length) < 0.6) continue;
    if (line.amount || NOT_A_NAME.test(keywordText(text))) continue;
    if (/^\d/.test(text) || /@|\.(?:com|net|org)\b/i.test(text)) continue;
    return { value: text, source: { lines: [line.number], text: line.text } };
  }
  return null;
}

const CURRENCY_CODE = /\b(USD|EUR|GBP|CAD|AUD|NZD|CHF|JPY|INR|SEK|NOK|DKK|PLN|MXN|ZAR|SGD|HKD)\b/;
const CURRENCY_SIGN = /[€£₹¥]/u;

function findCurrency(lines: Line[]): Extracted | null {
  for (const line of lines) {
    const code = CURRENCY_CODE.exec(line.text)?.[1];
    if (code) return { value: code, source: { lines: [line.number], text: line.text } };
  }
  for (const line of lines) {
    const sign = CURRENCY_SIGN.exec(line.text)?.[0];
    if (sign) return { value: sign, source: { lines: [line.number], text: line.text } };
  }
  for (const line of lines) {
    // A dollar sign, or the "S" OCR reads for one, in front of an amount.
    if (findAmounts(line.text).some((amount) => amount.symbol === '$')) {
      return { value: '$', source: { lines: [line.number], text: line.text } };
    }
  }
  return null;
}

const PAYMENT_METHODS: readonly (readonly [RegExp, string])[] = [
  [/\bVISA\b/, s.methodVisa],
  [/MASTER ?CARD/, s.methodMastercard],
  [/\bAMEX\b|AMERICAN EXPRESS/, s.methodAmex],
  [/\bDISCOVER\b/, s.methodDiscover],
  [/\bMAESTRO\b/, s.methodMaestro],
  [/APPLE ?PAY/, s.methodApplePay],
  [/GOOGLE ?PAY/, s.methodGooglePay],
  [/GIFT ?CARD/, s.methodGiftCard],
  [/\bDEBIT\b/, s.methodDebit],
  [/\bCREDIT\b/, s.methodCredit],
  [/CONTACTLESS/, s.methodContactless],
  [/\bCASH\b(?! ?BACK)/, s.methodCash],
];

function findPayment(lines: Line[]): Extracted | null {
  // The most specific method printed anywhere wins: a card's brand over "debit", either over cash.
  for (const [pattern, name] of PAYMENT_METHODS) {
    for (const line of lines) {
      if (pattern.test(keywordText(line.text))) {
        return { value: name, source: { lines: [line.number], text: line.text } };
      }
    }
  }
  return null;
}

// ---------------------------------------------------------------------------
// The whole receipt

const LEADING_QUANTITY = /^(\d{1,3}) ?[xX×@] +/;
const TRAILING_UNIT_PRICE = / (\d{1,3}) ?(?:@|[xX×]) ?\S*\d[.,]\d{2}\S*$/;
const TRAILING_QUANTITY = / [xX×] ?(\d{1,3})$/;

function itemFrom(entry: Entry): LineItem {
  let description = entry.label;
  let quantity = '';
  const leading = LEADING_QUANTITY.exec(description);
  const trailing = TRAILING_UNIT_PRICE.exec(description) ?? TRAILING_QUANTITY.exec(description);
  if (leading) {
    quantity = leading[1] ?? '';
    description = description.slice(leading[0].length);
  } else if (trailing) {
    quantity = trailing[1] ?? '';
    description = description.slice(0, trailing.index);
  }
  // A discount takes money off whether or not the printer gave it a sign. It is a line that
  // ends with the word, perhaps with a rate or code ("Member discount", "Coupon 10%"); one
  // that goes on ("Coupon book") is something bought.
  const discount = /\b(?:DISCOUNTS?|COUPONS?)\b[\s\d%.,:#*()-]*$/i.test(entry.label);
  return {
    description: description.trim(),
    quantity,
    amount: formatCents(discount ? -Math.abs(entry.amount.cents) : entry.amount.cents),
    source: sourceOf(entry),
  };
}

function sourceOf(entry: Entry): Source {
  return { lines: entry.lines, text: entry.text };
}

function extracted(entry: Entry | undefined): Extracted | null {
  return entry ? { value: formatCents(entry.amount.cents), source: sourceOf(entry) } : null;
}

function emptyFields(): Record<FieldKey, Extracted | null> {
  return {
    merchant: null,
    date: null,
    currency: null,
    subtotal: null,
    tax: null,
    tip: null,
    total: null,
    payment: null,
  };
}

export function parseReceipt(text: string, options: ParseOptions): ReceiptDraft {
  const lines = readLines(text);
  const entries = pairEntries(lines);
  const of = (role: Role) => entries.filter((entry) => entry.role === role);

  const totals = of('total');
  const subtotals = of('subtotal');
  const taxes = of('tax');
  const taxTotals = of('taxTotal');
  const tips = of('tip');

  // The items end where the figures that sum or pay for them begin.
  const summaryStart = entries.find((entry) => entry.role !== 'item' && entry.role !== 'ignore');
  const itemsEnd = summaryStart ? Math.min(...summaryStart.lines) : Infinity;
  const itemEntries = of('item').filter((entry) => Math.max(...entry.lines) < itemsEnd);

  const looksLikeReceipt =
    totals.length + subtotals.length + taxes.length + taxTotals.length > 0 ||
    itemEntries.length >= 3;
  if (!looksLikeReceipt) {
    return {
      looksLikeReceipt,
      fields: emptyFields(),
      date: null,
      taxLines: [],
      items: [],
      checks: [],
      basis: { adjustment: 0, tipInTotal: true },
    };
  }

  // A total printed again after a tip line includes the tip, so the last one counts; but a
  // total row with several figures belongs to a table (a VAT summary) and only stands in
  // when there is no other.
  const total = totals.filter((entry) => entry.count === 1).at(-1) ?? totals.at(-1);
  const subtotal = subtotals.at(-1);
  const tip = tips.at(-1);
  const totalAt = total ? Math.min(...total.lines) : Infinity;
  const aboveTotal = (entry: Entry) => Math.max(...entry.lines) < totalAt;
  const basis: CheckBasis = {
    adjustment: of('rounding')
      .filter(aboveTotal)
      .reduce((sum, entry) => sum + entry.amount.cents, 0),
    tipInTotal: !tip || aboveTotal(tip),
  };
  // A line that totals the tax replaces the lines it totals; otherwise every tax line adds up.
  const taxEntries = taxTotals.length > 0 ? taxTotals.slice(-1) : taxes;
  const taxCents = taxEntries.reduce((sum, entry) => sum + entry.amount.cents, 0);
  const tax: Extracted | null =
    taxEntries.length === 0
      ? null
      : {
          value: formatCents(taxCents),
          source: {
            lines: taxEntries.flatMap((entry) => entry.lines),
            text: taxEntries.map((entry) => entry.text).join(' | '),
          },
        };

  const currency = findCurrency(lines);
  const firstFigure = entries[0] ? Math.min(...entries[0].lines) : Infinity;
  const date = findDate(lines, options.dateOrder, currency?.value ?? null);
  const items = itemEntries.map(itemFrom);
  return {
    looksLikeReceipt,
    fields: {
      merchant: findMerchant(lines, firstFigure),
      date: date ? { value: date.iso, source: date.source } : null,
      currency,
      subtotal: extracted(subtotal),
      tax,
      tip: extracted(tip),
      total: extracted(total),
      payment: findPayment(lines),
    },
    date,
    taxLines: taxEntries.map((entry) => ({
      label: entry.label,
      amount: formatCents(entry.amount.cents),
      source: sourceOf(entry),
    })),
    items,
    checks: checkFigures({
      subtotal: subtotal?.amount.cents ?? null,
      tax: tax ? taxCents : null,
      tip: basis.tipInTotal ? (tip?.amount.cents ?? null) : null,
      total: total?.amount.cents ?? null,
      items: items.map((item) => parseAmount(item.amount) ?? 0),
      adjustment: basis.adjustment,
    }),
    basis,
  };
}

/**
 * Sums that a correct reading satisfies. A failed check does not say which
 * figure is wrong, only that the figures are worth a second look.
 */
export function checkFigures(figures: {
  subtotal: number | null;
  tax: number | null;
  tip: number | null;
  total: number | null;
  items: number[];
  /** Rounding between the sum and the total, in cents. */
  adjustment?: number;
}): Check[] {
  const checks: Check[] = [];
  const { subtotal, tax, tip, total } = figures;
  const adjustment = figures.adjustment ?? 0;
  if (
    subtotal !== null &&
    total !== null &&
    (tax !== null || tip !== null || adjustment !== 0 || subtotal !== total)
  ) {
    const expected = subtotal + (tax ?? 0) + (tip ?? 0) + adjustment;
    // Where prices include the tax (VAT), the subtotal plus any tip is already the total.
    const included = tax !== null && subtotal + (tip ?? 0) + adjustment === total;
    checks.push({
      kind: 'totals',
      ok: expected === total || included,
      expected: formatCents(included ? total : expected),
      total: formatCents(total),
    });
  }
  const against = subtotal ?? (tax === null && tip === null ? total : null);
  if (figures.items.length > 0 && against !== null) {
    const sum = figures.items.reduce((a, b) => a + b, 0);
    // With any rounding and tip, the items come to the total. Where the prices include VAT
    // and the subtotal is the net before it, that is the sum that holds.
    const toTotal = total !== null && sum + (tip ?? 0) + adjustment === total;
    const byTotal = subtotal === null || (sum !== subtotal && toTotal);
    checks.push({
      kind: 'items',
      ok: byTotal ? toTotal : sum === subtotal,
      sum: formatCents(byTotal ? sum + adjustment : sum),
      against: byTotal ? 'total' : 'subtotal',
      value: formatCents(byTotal && total !== null ? total : against),
    });
  }
  return checks;
}

// ---------------------------------------------------------------------------
// Export: the CSV downloads are in csv.ts, loaded when one is asked for.

// ---------------------------------------------------------------------------
// Preparing a photo for the engine

export type Size = { width: number; height: number };

/**
 * At most 12 megapixels go to the engine: a phone's photo of a receipt keeps
 * every printed character legible at that size, it stays well under the
 * 16.7 megapixel canvas an iPhone allows, and the engine's memory stays modest.
 */
export const MAX_OCR_PIXELS = 12_000_000;
/** A long, narrow receipt is held to this length so that it can be drawn everywhere. */
export const MAX_OCR_SIDE = Math.min(8192, MAX_CANVAS_SIDE);

/** The size to draw a photo at before it is read: scaled down in proportion, never enlarged. */
export function recognitionSize(size: Size): Size {
  if (!(size.width > 0 && size.height > 0)) throw new ToolError(s.emptyImage);
  const factor = Math.min(
    1,
    Math.sqrt(MAX_OCR_PIXELS / (size.width * size.height)),
    MAX_OCR_SIDE / Math.max(size.width, size.height),
  );
  if (factor >= 1) return { width: size.width, height: size.height };
  return {
    width: Math.max(1, Math.floor(size.width * factor)),
    height: Math.max(1, Math.floor(size.height * factor)),
  };
}

/** The engine's own failures are bare strings; this is the same failure, in words. */
export function recognitionError(cause: unknown): ToolError {
  return new ToolError(s.couldNotRead, { detail: s.couldNotReadDetail, cause });
}

// ---------------------------------------------------------------------------
// Corrections

export type Edits = Partial<Record<FieldKey, string>>;

/** The values to export: what the person typed where they typed something, else what was read. */
export function currentValues(draft: ReceiptDraft | null, edits: Edits): Record<FieldKey, string> {
  const values = {} as Record<FieldKey, string>;
  for (const key of FIELD_KEYS) values[key] = edits[key] ?? draft?.fields[key]?.value ?? '';
  return values;
}

/**
 * The checks for the figures as they stand, the person's corrections included, so that a
 * warning goes away once the misread figure is put right. An empty or unreadable value
 * counts as not printed.
 */
export function checksFor(
  draft: ReceiptDraft,
  values: Readonly<Record<FieldKey, string>>,
  items: readonly { amount: string }[],
): Check[] {
  const cents = (key: FieldKey) => parseAmount(values[key]);
  return checkFigures({
    subtotal: cents('subtotal'),
    tax: cents('tax'),
    tip: draft.basis.tipInTotal ? cents('tip') : null,
    total: cents('total'),
    items: items.map((item) => parseAmount(item.amount) ?? 0),
    adjustment: draft.basis.adjustment,
  });
}

/** The recognised text with the line numbers the sources refer to. */
export function numberedLines(text: string): string {
  const lines = text
    .slice(0, MAX_TEXT_CHARS)
    .replace(/\r\n?/g, '\n')
    .replace(/\n+$/, '')
    .split('\n');
  const width = String(lines.length).length;
  return lines.map((line, index) => `${String(index + 1).padStart(width)}  ${line}`).join('\n');
}

/** The other way to read the date's digits, when there is one. */
export function otherOrder(order: DateReading['order']): 'dmy' | 'mdy' | null {
  if (order === 'dmy') return 'mdy';
  if (order === 'mdy') return 'dmy';
  return null;
}
