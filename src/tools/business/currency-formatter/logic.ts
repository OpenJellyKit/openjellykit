import { roundTo } from '@/engines/decimal-numbers';
import { ToolError } from '@/lib/errors';
import type { Tone } from '@/lib/readout';
import type { Options } from './options';
import { s } from './strings';

/** A parsed amount: an exact decimal string for the formatter, and its value as a number. */
export type Amount = { decimal: string; value: number };

/** At most this many significant digits, so the decimal and its double agree exactly. */
export const MAX_DIGITS = 15;

/** The longest trimmed line read as an amount, with room for separators, signs and a code. */
const MAX_LINE = 100;

const GROUP_SEPARATORS = {
  dot: new Set([',', ' ', ' ', ' ', "'", '’', '_']),
  comma: new Set(['.', ' ', ' ', ' ', "'", '’', '_']),
} as const;

const SIGNS_AND_SYMBOLS = /^[\p{L}\p{Sc}\s+\-−]*/u;
const TRAILING_SIGNS_AND_SYMBOLS = /[\p{L}\p{Sc}\s+\-−]*$/u;
const MINUS = /[-−]/;

/**
 * Splits whole digits written with group separators. The first group has one to three digits,
 * the last exactly three, and those between two or three, which accepts both 1,234,567 and the
 * Indian 12,34,567 while refusing 1,2345 or 12,34.
 */
function wholeDigits(text: string, separators: ReadonlySet<string>): string | null {
  if (/^\d+$/.test(text)) return text;
  const groups: string[] = [];
  let current = '';
  for (const char of text) {
    if (char >= '0' && char <= '9') current += char;
    else if (separators.has(char) && current !== '') {
      groups.push(current);
      current = '';
    } else return null;
  }
  groups.push(current);
  const first = groups[0] ?? '';
  const last = groups[groups.length - 1] ?? '';
  if (first.length < 1 || first.length > 3 || last.length !== 3) return null;
  if (groups.slice(1, -1).some((group) => group.length < 2 || group.length > 3)) return null;
  return groups.join('');
}

/**
 * Reads one amount as people write it: an optional sign or currency symbol or code before or
 * after, parentheses for a negative, and group separators. Returns null when the text is not
 * an amount or has more than MAX_DIGITS significant digits.
 */
export function parseAmount(line: string, mark: Options['inputDecimal']): Amount | null {
  let text = line.trim();
  // No amount of MAX_DIGITS digits is this long, and the trailing patterns below backtrack in
  // quadratic time, so a pasted megabyte on one line would otherwise freeze the page.
  if (text.length > MAX_LINE) return null;
  let negative = false;
  if (text.startsWith('(') && text.endsWith(')')) {
    negative = true;
    text = text.slice(1, -1).trim();
  }
  const lead = SIGNS_AND_SYMBOLS.exec(text)?.[0] ?? '';
  text = text.slice(lead.length);
  const trail = TRAILING_SIGNS_AND_SYMBOLS.exec(text)?.[0] ?? '';
  text = text.slice(0, text.length - trail.length);
  const minuses = (lead + trail).split('').filter((char) => MINUS.test(char)).length;
  // A currency code or symbol may sit either side; a word that is longer is not an amount.
  if ((lead + trail).replace(/[^\p{L}]/gu, '').length > 3) return null;
  if (minuses > 1 || (negative && minuses > 0)) return null;
  if (minuses === 1) negative = true;
  if (text === '') return null;

  const decimalMark = mark === 'comma' ? ',' : '.';
  const at = text.lastIndexOf(decimalMark);
  const wholePart = at === -1 ? text : text.slice(0, at);
  const fraction = at === -1 ? '' : text.slice(at + 1);
  if (at !== -1 && !/^\d+$/.test(fraction)) return null;
  const whole =
    wholePart === '' && at !== -1 ? '0' : wholeDigits(wholePart, GROUP_SEPARATORS[mark]);
  if (whole === null) return null;

  const integer = whole.replace(/^0+(?=\d)/, '');
  const digits = `${integer}${fraction}`.replace(/^0+/, '').replace(/0+$/, '');
  if (integer.length > MAX_DIGITS || digits.length > MAX_DIGITS) return null;
  const unsigned = fraction === '' ? integer : `${integer}.${fraction}`;
  const isZero = digits === '';
  const decimal = negative && !isZero ? `-${unsigned}` : unsigned;
  return { decimal, value: Number(decimal) };
}

function currencyCode(raw: string): string {
  const code = raw.trim().toUpperCase();
  if (code === '') throw new ToolError(s.enterCurrency);
  if (!/^[A-Z]{3}$/.test(code)) throw new ToolError(s.badCurrency(raw.trim()));
  const supported =
    typeof Intl.supportedValuesOf === 'function' ? Intl.supportedValuesOf('currency') : null;
  if (supported && !supported.includes(code)) throw new ToolError(s.unknownCurrency(code));
  return code;
}

function localeTag(raw: string): string {
  const tag = raw.trim();
  if (tag === '') throw new ToolError(s.enterLocale);
  try {
    return Intl.getCanonicalLocales(tag)[0] ?? tag;
  } catch {
    throw new ToolError(s.badLocale(tag));
  }
}

export type Formatter = {
  format: (amount: Amount) => string;
  /** The locale the browser really used, which differs when it lacks the one asked for. */
  locale: string;
  asked: string;
  fractionDigits: number;
};

export function makeFormatter(options: Options): Formatter {
  const asked = localeTag(options.locale);
  const currency = currencyCode(options.currency);
  const digits = options.decimals === 'auto' ? undefined : Number(options.decimals);
  const intl = new Intl.NumberFormat(asked, {
    style: 'currency',
    currency,
    currencyDisplay: options.display,
    currencySign: options.negatives,
    useGrouping: options.grouping,
    ...(digits === undefined
      ? {}
      : { minimumFractionDigits: digits, maximumFractionDigits: digits }),
  });
  const resolved = intl.resolvedOptions();
  const fractionDigits = resolved.maximumFractionDigits ?? 2;
  const format = (amount: Amount) => {
    // An amount that rounds to zero is shown without a sign, never as "-$0.00".
    const zero = roundTo(Math.abs(amount.value), fractionDigits) === 0;
    const decimal = zero ? amount.decimal.replace(/^-/, '') : amount.decimal;
    // Formatting the decimal string keeps every digit exact where the browser supports it; where
    // it does not, the string becomes a number, which is exact for MAX_DIGITS digits.
    const text = intl.format(decimal as Intl.StringNumericLiteral);
    return options.plainSpaces ? text.replace(/[  ]/g, ' ') : text;
  };
  return { format, locale: resolved.locale, asked, fractionDigits };
}

/** Whether the browser has formatting data for the language of the requested locale. */
function hasLocale(tag: string): boolean {
  return Intl.NumberFormat.supportedLocalesOf([tag]).length > 0;
}

export function formatAmounts(
  input: string,
  options: Options,
): { output: string; notice?: { tone: Tone; text: string } } {
  const formatter = makeFormatter(options);
  let formatted = 0;
  let skipped = 0;
  let firstSkipped = 0;
  const lines = input.split(/\r?\n/).map((line, index) => {
    if (line.trim() === '') return '';
    const amount = parseAmount(line, options.inputDecimal);
    if (!amount) {
      skipped += 1;
      if (firstSkipped === 0) firstSkipped = index + 1;
      return line;
    }
    formatted += 1;
    return formatter.format(amount);
  });
  const output = lines.join('\n');
  if (skipped > 0) {
    return { output, notice: { tone: 'warn', text: s.skipped(skipped, firstSkipped) } };
  }
  if (!hasLocale(formatter.asked)) {
    return {
      output,
      notice: { tone: 'warn', text: s.fellBack(formatter.asked, formatter.locale) },
    };
  }
  return { output, notice: { tone: 'info', text: s.done(formatted) } };
}
