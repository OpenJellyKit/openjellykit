/**
 * Reads a number someone typed or pasted into a field, in whichever of the
 * common ways people write numbers: "250,000", "1.234,56", "1 000", "1'000",
 * "−12". The one rule for every number field (`NumberInput` in src/ui).
 *
 * Grouping marks (spaces of every width and apostrophes) between digits are
 * dropped. Then for commas and dots:
 *
 * - both appear: the one that comes last is the decimal sign, the other groups;
 * - one kind appears more than once: it groups;
 * - one appears once: it groups only when it is the visitor's own group
 *   separator, follows one to three digits (not starting with 0) and is
 *   followed by exactly three;
 *   otherwise it is the decimal sign.
 *
 * So "250,000" is 250000 to someone whose browser writes 250,000, and 250 to
 * someone whose browser writes 250,5 for a quarter past 250; "1,5" is 1.5 to both.
 */

export type NumberText =
  /** A finite number. */
  | { readonly kind: 'number'; readonly value: number }
  /** On the way to a number: empty, a lone sign, "1e", "-.". Not an error yet. */
  | { readonly kind: 'partial' }
  /** Not a number, however it is finished. */
  | { readonly kind: 'invalid' };

const PARTIAL: NumberText = { kind: 'partial' };
const INVALID: NumberText = { kind: 'invalid' };

// Space, no-break space, figure space, thin space, narrow no-break space, and
// the straight and curly apostrophes Swiss and Indian writing groups with.
const GROUPING_MARKS = /(\d)[\s    '’]+(?=\d)/g;
const MINUS_SIGNS = /^[−‒–﹣－]/;
const SHAPE = /^([-+]?)([\d.,]*)(?:[eE]([-+]?)(\d*))?$/;

const groupCache = new Map<string, string>();

/**
 * The character the given locale (by default the visitor's) groups thousands
 * with: "," in en-US and en-IN, "." in de-DE, a narrow space in fr-FR.
 */
export function localeGroupSeparator(locale?: string): string {
  const key = locale ?? '';
  const cached = groupCache.get(key);
  if (cached !== undefined) return cached;
  let separator = ',';
  try {
    const part = new Intl.NumberFormat(locale)
      .formatToParts(1234567.5)
      .find((item) => item.type === 'group');
    separator = part?.value ?? '';
  } catch {
    // An unknown locale tag: assume the most common writing.
  }
  groupCache.set(key, separator);
  return separator;
}

const decimalCache = new Map<string, ',' | '.'>();

/**
 * The decimal sign the given locale (by default the visitor's) writes: "." in
 * en-US, "," in de-DE and fr-FR. A locale whose sign is neither reads as ".".
 */
export function localeDecimalSeparator(locale?: string): ',' | '.' {
  const key = locale ?? '';
  const cached = decimalCache.get(key);
  if (cached !== undefined) return cached;
  let separator: ',' | '.' = '.';
  try {
    const part = new Intl.NumberFormat(locale)
      .formatToParts(1.5)
      .find((item) => item.type === 'decimal');
    if (part?.value === ',') separator = ',';
  } catch {
    // An unknown locale tag: assume the most common writing.
  }
  decimalCache.set(key, separator);
  return separator;
}

/**
 * A value as a number field shows it: no grouping, and the visitor's decimal
 * sign, so that editing what is shown reads back the same way. Where "." groups
 * (de-DE), "1.12" with a 5 typed after it would read as 1125; "1,125" does not.
 */
export function numberText(value: number, decimal: ',' | '.' = localeDecimalSeparator()): string {
  const text = String(value);
  return decimal === ',' ? text.replace('.', ',') : text;
}

/**
 * Reads `text` as a number. `group` is the visitor's group separator, from
 * `localeGroupSeparator()`; it only decides a single comma or dot that could be
 * either ("250,000").
 */
export function parseNumberText(text: string, group: string = localeGroupSeparator()): NumberText {
  const cleaned = text.trim().replace(MINUS_SIGNS, '-').replace(GROUPING_MARKS, '$1');
  const shape = SHAPE.exec(cleaned);
  if (!shape) return INVALID;
  const [, sign = '', body = '', exponentSign, exponentDigits] = shape;

  const mantissa = decimalBody(body, group);
  if (mantissa === null) return INVALID;
  if (!/\d/.test(mantissa)) {
    // "", "-", "." and "-." can still become numbers; "e5" and "-e" cannot.
    return exponentSign === undefined && mantissa.length <= 1 ? PARTIAL : INVALID;
  }
  if (exponentSign !== undefined && !exponentDigits) return PARTIAL;

  const value = Number(
    `${sign}${mantissa}${exponentDigits ? `e${exponentSign ?? ''}${exponentDigits}` : ''}`,
  );
  if (!Number.isFinite(value)) return INVALID;
  // "-0" on the way to "-0.5" is zero, not a negative zero.
  return { kind: 'number', value: value === 0 ? 0 : value };
}

/** Digits with at most one ".", or null when the commas and dots make no sense. */
function decimalBody(body: string, group: string): string | null {
  const commas = count(body, ',');
  const dots = count(body, '.');
  if (commas === 0 && dots === 0) return body;

  let decimal: ',' | '.' | null;
  if (commas > 0 && dots > 0) {
    decimal = body.lastIndexOf(',') > body.lastIndexOf('.') ? ',' : '.';
  } else {
    const mark = commas > 0 ? ',' : '.';
    const times = commas + dots;
    decimal = times > 1 || groupsThousands(body, mark, group) ? null : mark;
  }

  const grouping = decimal === ',' ? '.' : decimal === '.' ? ',' : body.includes(',') ? ',' : '.';
  // The decimal sign comes once, after every grouping mark.
  if (decimal !== null) {
    if (count(body, decimal) > 1) return null;
    if (body.lastIndexOf(grouping) > body.indexOf(decimal)) return null;
  }
  const digits = body.split(grouping).join('');
  return decimal === ',' ? digits.replace(',', '.') : digits;
}

function groupsThousands(body: string, mark: string, group: string): boolean {
  if (mark !== group) return false;
  const at = body.indexOf(mark);
  // A number written with groups never starts with a zero: "0,125" is a fraction.
  return /^[1-9]\d{0,2}$/.test(body.slice(0, at)) && /^\d{3}$/.test(body.slice(at + 1));
}

function count(text: string, char: string): number {
  let total = 0;
  for (const item of text) if (item === char) total += 1;
  return total;
}
