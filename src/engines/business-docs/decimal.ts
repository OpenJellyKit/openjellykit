/**
 * Exact decimal numbers as a scaled BigInt: the value is `units / 10^scale`.
 * Money never passes through binary floating point, so 0.1 + 0.2 is 0.3 and a
 * long invoice adds up to the cent.
 */
export type Dec = { readonly units: bigint; readonly scale: number };

export const ZERO: Dec = { units: 0n, scale: 0 };

const DECIMAL = /^([+-]?)(\d*)(?:[.,](\d*))?$/;

export type ParseResult =
  { ok: true; value: Dec } | { ok: false; reason: 'nan' | 'decimals' | 'long' };

/**
 * Reads a decimal as a person types it: optional sign (the typographic minus
 * too), digits, and a dot or a comma for the decimal point. Spaces are
 * ignored. Thousands separators are not accepted, because "1,234" means
 * 1234 in one country and 1.234 in another. Blank is zero.
 */
export function parseDec(text: string, maxScale: number, maxIntDigits = 13): ParseResult {
  const clean = text.replace(/[\s  ]/g, '').replace(/−/g, '-');
  if (clean === '') return { ok: true, value: ZERO };
  const match = DECIMAL.exec(clean);
  if (!match) return { ok: false, reason: 'nan' };
  const sign = match[1] ?? '';
  const whole = match[2] ?? '';
  const fraction = (match[3] ?? '').replace(/0+$/, '');
  if (whole === '' && (match[3] ?? '') === '') return { ok: false, reason: 'nan' };
  if (fraction.length > maxScale) return { ok: false, reason: 'decimals' };
  if (whole.replace(/^0+/, '').length > maxIntDigits) return { ok: false, reason: 'long' };
  const magnitude = BigInt((whole || '0') + fraction);
  return {
    ok: true,
    value: { units: sign === '-' ? -magnitude : magnitude, scale: fraction.length },
  };
}

export function pow10(n: number): bigint {
  return 10n ** BigInt(n);
}

/** Divides and rounds half away from zero, the rounding people expect on a bill. */
export function roundDiv(numerator: bigint, denominator: bigint): bigint {
  if (denominator < 0n) return roundDiv(-numerator, -denominator);
  const negative = numerator < 0n;
  const n = negative ? -numerator : numerator;
  const q = n / denominator;
  const r = n % denominator;
  const rounded = r * 2n >= denominator ? q + 1n : q;
  return negative ? -rounded : rounded;
}

export function add(a: Dec, b: Dec): Dec {
  const scale = Math.max(a.scale, b.scale);
  return {
    units: a.units * pow10(scale - a.scale) + b.units * pow10(scale - b.scale),
    scale,
  };
}

/** The shortest exact decimal string: "1.5", "-0.125", "3". */
export function decToString(d: Dec): string {
  const negative = d.units < 0n;
  const digits = (negative ? -d.units : d.units).toString().padStart(d.scale + 1, '0');
  const whole = digits.slice(0, digits.length - d.scale);
  const fraction = digits.slice(digits.length - d.scale).replace(/0+$/, '');
  const body = fraction ? `${whole}.${fraction}` : whole;
  return negative && d.units !== 0n ? `-${body}` : body;
}

/** Minor units (cents) as an exact decimal string in major units: 12345n, 2 -> "123.45". */
export function minorToString(minor: bigint, digits: number): string {
  return decToString({ units: minor, scale: digits });
}

export function abs(n: bigint): bigint {
  return n < 0n ? -n : n;
}
