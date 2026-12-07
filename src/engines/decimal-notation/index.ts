/**
 * Decimal-notation engine: numbers as their written digits.
 *
 * A number is kept as an exact whole-number coefficient and a power of ten,
 * with the trailing zeros it was written with, because those zeros carry its
 * precision: 1.20 has three significant figures and 1.2 has two. Reads plain
 * decimals, E notation and "× 10^n" forms (with superscript exponents),
 * counts significant figures, rounds to a number of them, and writes the
 * result in plain, scientific, E, engineering and SI-prefix notation. Used by
 * the significant figures and scientific notation calculators. See README.md.
 */
import { superscript } from '@/engines/number-display';
import { ToolError } from '@/lib/errors';
import { s } from './strings';

/** ±coefficient × 10^exponent. Trailing zeros of the coefficient are significant. */
export type Decimal = { negative: boolean; coefficient: bigint; exponent: number };

/** How a written character counts towards the significant figures. */
export type DigitRole = 'sign' | 'leading' | 'significant' | 'uncertain' | 'point' | 'notation';

export type ParsedNumber = {
  /** The value with the precision it was written with. */
  value: Decimal;
  /** The number as read, split into runs of characters with their roles. */
  marks: { text: string; role: DigitRole }[];
  /**
   * Significant figures. min < max only for a whole number written without a
   * decimal point that ends in zeros (1200: 2 to 4), where they are ambiguous.
   */
  sigFigs: { min: number; max: number };
  isZero: boolean;
  /** Whether it was written as a power of ten (E or × 10ⁿ). */
  scientific: boolean;
};

export const MAX_LENGTH = 200;
export const MAX_EXPONENT = 10_000;
/** Plain decimals longer than this are not written out. */
export const MAX_PLAIN_LENGTH = 1000;

const SUPER = '⁰¹²³⁴⁵⁶⁷⁸⁹';

function fromSuperscript(text: string): string {
  return text
    .split('')
    .map((ch) => (ch === '⁻' ? '-' : ch === '⁺' ? '+' : String(SUPER.indexOf(ch))))
    .join('');
}

function digitCount(n: bigint): number {
  return (n < 0n ? -n : n).toString().length;
}

function readMantissa(text: string): string | null {
  let m = text;
  if (/^\d{1,3}(,\d{3})+(\.\d*)?$/.test(m)) m = m.replace(/,/g, '');
  else if (/^\d*,\d*$/.test(m)) m = m.replace(',', '.');
  return /^(\d+(?:\.\d*)?|\.\d+)$/.test(m) ? m : null;
}

/**
 * Reads "0.00450", "-1,234.5", "4.5e-3", "4.5E+3", "4.5 × 10^-3",
 * "4.5x10⁻³", "4.5·10^3" and "10^6". A single comma with no point is read
 * as a decimal comma (0,5); groups of three after commas as thousands (1,234).
 */
export function parseNumber(input: string): ParsedNumber {
  const raw = input.trim();
  if (raw === '') throw new ToolError(s.empty);
  if (raw.length > MAX_LENGTH) throw new ToolError(s.tooLong(MAX_LENGTH));
  const text = raw
    .replace(/[−‒–]/g, '-')
    .replace(/[\s   _']/g, '')
    .replace(/\^?([⁺⁻]?[⁰¹²³⁴⁵⁶⁷⁸⁹]+)/g, (_, sup: string) => `^${fromSuperscript(sup)}`);
  const invalid = () => {
    const shown = raw.length > 40 ? `${raw.slice(0, 40)}…` : raw;
    return new ToolError(s.notANumber(shown), { detail: s.forms });
  };

  let sign = '';
  let mantissaText: string | null = null;
  let power = 0;
  let notation: 'none' | 'e' | 'times' = 'none';
  let match: RegExpExecArray | null;
  if ((match = /^([+-]?)([\d.,]+)e([+-]?\d+)$/i.exec(text))) {
    [sign = '', mantissaText = null] = [match[1], readMantissa(match[2] ?? '')];
    power = Number(match[3]);
    notation = 'e';
  } else if ((match = /^([+-]?)(?:([\d.,]+)[x×*·⋅])?10\^([+-]?\d+)$/i.exec(text))) {
    sign = match[1] ?? '';
    mantissaText = match[2] === undefined ? '1' : readMantissa(match[2]);
    power = Number(match[3]);
    notation = 'times';
  } else if ((match = /^([+-]?)([\d.,]+)$/.exec(text))) {
    sign = match[1] ?? '';
    mantissaText = readMantissa(match[2] ?? '');
  }
  if (mantissaText === null) throw invalid();
  if (!Number.isSafeInteger(power) || Math.abs(power) > MAX_EXPONENT) {
    throw new ToolError(s.exponentTooLarge(MAX_EXPONENT.toLocaleString('en-US')));
  }

  const hasPoint = mantissaText.includes('.');
  const [intPart = '', fracPart = ''] = mantissaText.split('.');
  const all = intPart + fracPart;
  const first = all.search(/[1-9]/);
  const isZero = first === -1;
  const sigDigits = isZero ? '' : all.slice(first);
  const trailing = isZero ? 0 : sigDigits.length - sigDigits.replace(/0+$/, '').length;
  const ambiguous = !hasPoint && trailing > 0;
  const sigFigs = ambiguous
    ? { min: sigDigits.length - trailing, max: sigDigits.length }
    : { min: sigDigits.length, max: sigDigits.length };

  const marks: ParsedNumber['marks'] = [];
  const push = (ch: string, role: DigitRole) => {
    const last = marks[marks.length - 1];
    if (last && last.role === role) last.text += ch;
    else marks.push({ text: ch, role });
  };
  if (sign === '-') push('-', 'sign');
  let index = 0;
  for (const ch of mantissaText) {
    if (ch === '.') {
      push('.', 'point');
      continue;
    }
    if (isZero || index < first) push(ch, 'leading');
    else if (ambiguous && index >= all.length - trailing) push(ch, 'uncertain');
    else push(ch, 'significant');
    index++;
  }
  if (notation === 'e') push(`e${power}`, 'notation');
  if (notation === 'times') push(` × 10${superscript(power)}`, 'notation');

  return {
    value: {
      negative: sign === '-' && !isZero,
      coefficient: isZero ? 0n : BigInt(sigDigits),
      exponent: power - fracPart.length,
    },
    marks,
    sigFigs,
    isZero,
    scientific: notation !== 'none',
  };
}

/**
 * The value without the zeros whose significance is ambiguous: 1200 becomes
 * 12 × 10², while 1200. and 1.200 × 10³ keep theirs.
 */
export function withoutUncertainZeros(parsed: ParsedNumber): Decimal {
  const drop = parsed.sigFigs.max - parsed.sigFigs.min;
  if (drop === 0) return parsed.value;
  const { value } = parsed;
  return {
    ...value,
    coefficient: value.coefficient / 10n ** BigInt(drop),
    exponent: value.exponent + drop,
  };
}

export type RoundingMode = 'half-up' | 'half-even';

/**
 * Rounds to exactly `figures` significant figures, padding with significant
 * zeros when the value has fewer. Ties go away from zero ('half-up', as taught
 * in school) or to the even digit ('half-even', as in many lab standards).
 * Zero stays zero.
 */
export function roundSignificant(v: Decimal, figures: number, mode: RoundingMode): Decimal {
  if (v.coefficient === 0n) return v;
  const length = digitCount(v.coefficient);
  if (length <= figures) {
    const pad = figures - length;
    return { ...v, coefficient: v.coefficient * 10n ** BigInt(pad), exponent: v.exponent - pad };
  }
  let dropped = length - figures;
  const divisor = 10n ** BigInt(dropped);
  let q = v.coefficient / divisor;
  const twice = 2n * (v.coefficient % divisor);
  if (twice > divisor || (twice === divisor && (mode === 'half-up' || q % 2n === 1n))) q++;
  if (digitCount(q) > figures) {
    q /= 10n;
    dropped++;
  }
  return { ...v, coefficient: q, exponent: v.exponent + dropped };
}

/** Significant figures of a value: the digits of its coefficient (0 for zero). */
export function figuresOf(v: Decimal): number {
  return v.coefficient === 0n ? 0 : digitCount(v.coefficient);
}

/** The power of ten of the leading digit: 4.5 × 10⁻³ → -3. 0 for zero. */
export function orderOf(v: Decimal): number {
  return v.coefficient === 0n ? 0 : v.exponent + digitCount(v.coefficient) - 1;
}

/** Mantissa and exponent with the point after `lead` digits; zeros fill a short coefficient. */
function split(v: Decimal, lead: number): { mantissa: string; exponent: number } {
  const sign = v.negative ? '-' : '';
  if (v.coefficient === 0n) return { mantissa: '0', exponent: 0 };
  const digits = v.coefficient.toString().padEnd(lead, '0');
  const head = digits.slice(0, lead);
  const tail = digits.slice(lead);
  return {
    mantissa: `${sign}${head}${tail ? `.${tail}` : ''}`,
    exponent: orderOf(v) - (lead - 1),
  };
}

/** Normalised scientific form: mantissa in [1, 10). 4.50 × 10⁻³ is { "4.50", -3 }. */
export function scientificParts(v: Decimal): { mantissa: string; exponent: number } {
  return split(v, 1);
}

/** Engineering form: exponent a multiple of 3, mantissa in [1, 1000). */
export function engineeringParts(v: Decimal): { mantissa: string; exponent: number } {
  const order = orderOf(v);
  const exponent = Math.floor(order / 3) * 3;
  return split(v, order - exponent + 1);
}

/** "4.50 × 10⁻³"; zero is "0". */
export function timesTen(parts: { mantissa: string; exponent: number }): string {
  return parts.mantissa === '0' ? '0' : `${parts.mantissa} × 10${superscript(parts.exponent)}`;
}

/** "4.50e-3", as calculators and programming languages write it. */
export function eNotation(parts: { mantissa: string; exponent: number }): string {
  return `${parts.mantissa}e${parts.exponent}`;
}

const SI_PREFIXES: Record<number, string> = {
  [-30]: 'q',
  [-27]: 'r',
  [-24]: 'y',
  [-21]: 'z',
  [-18]: 'a',
  [-15]: 'f',
  [-12]: 'p',
  [-9]: 'n',
  [-6]: 'µ',
  [-3]: 'm',
  0: '',
  3: 'k',
  6: 'M',
  9: 'G',
  12: 'T',
  15: 'P',
  18: 'E',
  21: 'Z',
  24: 'Y',
  27: 'R',
  30: 'Q',
};

/** The engineering mantissa with its SI prefix symbol (4.5 m for 4.5 × 10⁻³), when one exists. */
export function siPrefix(v: Decimal): { mantissa: string; symbol: string } | undefined {
  const parts = engineeringParts(v);
  const symbol = SI_PREFIXES[parts.exponent];
  return symbol === undefined ? undefined : { mantissa: parts.mantissa, symbol };
}

/**
 * The value as a plain decimal, or undefined when it would be longer than
 * MAX_PLAIN_LENGTH. `exact` is false when plain notation cannot show the
 * precision: significant zeros at the end of a whole number followed by more
 * zeros (1.20 × 10⁴ is 12000 either way). Significant zeros that end exactly
 * at the units digit get a trailing point: 1.200 × 10³ is "1200.".
 */
export function toPlain(v: Decimal): { text: string; exact: boolean } | undefined {
  const digits = v.coefficient.toString();
  const sign = v.negative ? '-' : '';
  const length = digits.length + Math.abs(v.exponent) + 2;
  if (length > MAX_PLAIN_LENGTH) return undefined;
  if (v.coefficient === 0n && v.exponent >= 0) return { text: '0', exact: true };
  if (v.exponent >= 0) {
    const endsInZero = v.coefficient !== 0n && digits.endsWith('0');
    if (v.exponent === 0) return { text: `${sign}${digits}${endsInZero ? '.' : ''}`, exact: true };
    return { text: `${sign}${digits}${'0'.repeat(v.exponent)}`, exact: !endsInZero };
  }
  const places = -v.exponent;
  const text =
    digits.length > places
      ? `${digits.slice(0, digits.length - places)}.${digits.slice(digits.length - places)}`
      : `0.${'0'.repeat(places - digits.length)}${digits}`;
  return { text: `${sign}${text}`, exact: true };
}
