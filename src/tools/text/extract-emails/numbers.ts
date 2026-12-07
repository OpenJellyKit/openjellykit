import { codePointBefore } from '@/engines/text-extract';
import type { Options } from './options';
import { s } from './strings';

/** An exact decimal: (negative ? -1 : 1) * digits / 10^scale. */
export type Decimal = { negative: boolean; digits: bigint; scale: number };

export type FoundNumber = { text: string; value: Decimal };

export type NumbersResult = { output: string; notice: { tone: 'ok' | 'info'; text: string } };

/** The options of the Numbers find, under the names its functions have always used. */
export type NumberOptions = {
  separators: Options['separators'];
  negatives: boolean;
  order: Options['numOrder'];
  unique: boolean;
};

type Style = NumberOptions['separators'];

// A number with an exponent beyond this is left out: 1e999999 would otherwise
// become a number with a million digits.
const MAX_EXPONENT = 300;
const AVERAGE_PLACES = 10;

function pattern(style: Style): RegExp {
  const group = style === 'comma' ? ',' : style === 'period' ? '\\.' : null;
  const point = style === 'period' ? ',' : '\\.';
  const integer = group ? `\\d{1,3}(?:${group}\\d{3})+(?!\\d)|\\d+` : '\\d+';
  return new RegExp(
    `([-+\\u2212]?)(?:(${integer})(?:${point}(\\d+))?|${point}(\\d+))(?:[eE]([-+]?\\d+))?`,
    'g',
  );
}

const LETTER_BEFORE = /[\p{L}\p{M}_]/u;
// A sign only counts when it does not follow something it could be joining:
// a word (COVID-19), a number (2020-2021) or a closing bracket.
const SIGN_JOINS = /[\p{L}\p{M}\p{N}_)\]}%]/u;

/** Every number in the text, in order, with the exact value it stands for. */
export function findNumbers(text: string, style: Style, readNegatives: boolean): FoundNumber[] {
  const regex = pattern(style);
  const out: FoundNumber[] = [];
  let match: RegExpExecArray | null;
  while ((match = regex.exec(text)) !== null) {
    const [whole, rawSign = '', intPart, fracPart, dotFrac, exponent] = match;
    let start = match.index;
    let sign = rawSign;
    if (sign && SIGN_JOINS.test(codePointBefore(text, start))) {
      start += 1;
      sign = '';
    }
    const before = codePointBefore(text, start);
    if (LETTER_BEFORE.test(before)) continue;
    if (dotFrac !== undefined && /[\d.,]/.test(before)) {
      // "1.2.3": the second point does not start a new decimal; read the digits after it alone.
      regex.lastIndex = start + 1;
      continue;
    }
    const exp = exponent === undefined ? 0 : Number(exponent);
    if (Math.abs(exp) > MAX_EXPONENT) continue;

    const integerDigits = (intPart ?? '').replace(/[^\d]/g, '');
    const fraction = fracPart ?? dotFrac ?? '';
    let fractionEnd = fraction.length;
    while (fractionEnd > 0 && fraction.charCodeAt(fractionEnd - 1) === 48) fractionEnd -= 1;
    const significantFraction = fraction.slice(0, fractionEnd);
    const scale = significantFraction.length - exp;
    if (Math.abs(scale) > MAX_EXPONENT) continue;
    const negative = readNegatives && (sign === '-' || sign === '−');
    const value = normalise({
      negative,
      digits: BigInt(`${integerDigits}${significantFraction}` || '0'),
      scale,
    });
    const shown = `${negative ? '-' : ''}${integerDigits || '0'}${fraction ? `.${fraction}` : ''}${
      exponent === undefined ? '' : `e${exp}`
    }`;
    out.push({ text: shown, value });
    if (whole.length === 0) regex.lastIndex += 1;
  }
  return out;
}

function normalise(value: Decimal): Decimal {
  let { digits, scale } = value;
  if (scale < 0) {
    digits *= 10n ** BigInt(-scale);
    scale = 0;
  }
  if (digits === 0n) scale = 0;
  else if (scale > 0 && digits % 10n === 0n) {
    // One cut on the decimal string: dividing by ten once per zero is quadratic
    // on a long run of zeros (1.000…0 with half a million of them).
    const text = digits.toString();
    let end = text.length;
    while (end > 1 && scale > 0 && text.charCodeAt(end - 1) === 48) {
      end -= 1;
      scale -= 1;
    }
    digits = BigInt(text.slice(0, end));
  }
  return { negative: value.negative && digits !== 0n, digits, scale };
}

function signed(value: Decimal, scale: number): bigint {
  const scaled = value.digits * 10n ** BigInt(scale - value.scale);
  return value.negative ? -scaled : scaled;
}

export function compareDecimals(a: Decimal, b: Decimal): number {
  const scale = Math.max(a.scale, b.scale);
  const x = signed(a, scale);
  const y = signed(b, scale);
  return x < y ? -1 : x > y ? 1 : 0;
}

/** The plain decimal form: no grouping, a point for decimals, no exponent. */
export function formatDecimal(value: Decimal): string {
  const text = value.digits.toString().padStart(value.scale + 1, '0');
  const whole = text.slice(0, text.length - value.scale);
  const fraction = value.scale > 0 ? `.${text.slice(text.length - value.scale)}` : '';
  return `${value.negative ? '-' : ''}${whole}${fraction}`;
}

export function sumDecimals(values: readonly Decimal[]): Decimal {
  const scale = values.reduce((most, value) => Math.max(most, value.scale), 0);
  const total = values.reduce((acc, value) => acc + signed(value, scale), 0n);
  return normalise({ negative: total < 0n, digits: total < 0n ? -total : total, scale });
}

/** The sum divided by the count, rounded half away from zero to ten decimal places. */
export function averageDecimals(values: readonly Decimal[]): Decimal {
  const sum = sumDecimals(values);
  const count = BigInt(values.length);
  const scaled = sum.digits * 10n ** BigInt(AVERAGE_PLACES);
  const divisor = count * 10n ** BigInt(sum.scale);
  let quotient = scaled / divisor;
  if ((scaled % divisor) * 2n >= divisor) quotient += 1n;
  return normalise({ negative: sum.negative, digits: quotient, scale: AVERAGE_PLACES });
}

export function extractNumbers(text: string, options: NumberOptions): NumbersResult {
  let found = findNumbers(text, options.separators, options.negatives);
  if (found.length === 0) return { output: '', notice: { tone: 'info', text: s.noNumbers } };

  if (options.unique) {
    // 1.50 and 1.5 are the same number, so the key is the value, not the spelling.
    const firstByValue = new Map<string, FoundNumber>();
    for (const item of found) {
      const key = formatDecimal(item.value);
      if (!firstByValue.has(key)) firstByValue.set(key, item);
    }
    found = [...firstByValue.values()];
  }
  if (options.order !== 'appearance') {
    const direction = options.order === 'ascending' ? 1 : -1;
    // Array.prototype.sort is stable, so equal values keep the order they were found in.
    found = [...found].sort((a, b) => direction * compareDecimals(a.value, b.value));
  }

  const values = found.map((item) => item.value);
  const sorted = [...values].sort(compareDecimals);
  const min = sorted[0];
  const max = sorted[sorted.length - 1];
  if (!min || !max) return { output: '', notice: { tone: 'info', text: s.noNumbers } };
  return {
    output: found.map((item) => item.text).join('\n'),
    notice: {
      tone: 'ok',
      text: s.numbersSummary(
        found.length,
        formatDecimal(sumDecimals(values)),
        formatDecimal(averageDecimals(values)),
        formatDecimal(min),
        formatDecimal(max),
      ),
    },
  };
}
