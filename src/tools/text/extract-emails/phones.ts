import { codePointBefore } from '@/engines/text-extract';
import { ToolError } from '@/lib/errors';
import type { Options } from './options';
import { s } from './strings';

export type FoundPhone = {
  /** The number as it appears, with runs of spaces closed up. */
  written: string;
  /** Every digit, without an international 00 prefix or a (0) trunk digit. */
  digits: string;
  /** Written with + or 00, so the digits start with a country calling code. */
  international: boolean;
};

/** The options of the Phone numbers find, under the names its functions have always used. */
export type PhoneOptions = {
  format: Options['phoneFormat'];
  countryCode: string;
  dropTrunkZero: boolean;
  unique: boolean;
};

export type PhoneResult = { output: string; notice: { tone: 'ok' | 'info'; text: string } };

const SPACE = '[ \\t\\u00A0]';
const SEPARATOR = `(?:${SPACE}?[-./\\u2010-\\u2013]${SPACE}?|${SPACE}{1,2})`;
const GROUP = `(?:\\(\\d{1,5}\\)(?:${SPACE}?\\d{1,14})?|\\d{1,14})`;
const CANDIDATE = new RegExp(
  `(?:[+\\uFF0B]${SPACE}?)?(?:\\(\\d{1,5}\\)${SPACE}?)?\\d{1,14}(?:${SEPARATOR}${GROUP})*`,
  'g',
);

// Shapes that look like a phone number but are something else.
const DATE_FIRST = /^\d{4}[-./]\d{1,2}[-./]\d{1,2}(?!\d)/;
const DATE_LAST = /^\d{1,2}[-./]\d{1,2}[-./]\d{2,4}$/;
const IPV4 = /^\d{1,3}(?:\.\d{1,3}){3}$/;
const DECIMAL = /^\d+[.,]\d+$/;

// A number touching one of these is part of a word or a code (SKU A5551234567).
// Scripts written without spaces (Japanese, Chinese, Thai) may run straight into
// a number, so their letters do not count.
const JOINS = /[\p{N}_\p{Script=Latin}\p{Script=Cyrillic}\p{Script=Greek}]/u;

const MIN_DIGITS = 7;
const MAX_DIGITS = 15;

/** Phone numbers in the order they appear, recognised by their shape. */
export function findPhoneNumbers(text: string): FoundPhone[] {
  const out: FoundPhone[] = [];
  for (const match of text.matchAll(CANDIDATE)) {
    const raw = match[0];
    const before = codePointBefore(text, match.index);
    const after = text.charAt(match.index + raw.length);
    if (JOINS.test(before) || JOINS.test(after)) continue;
    // Part of a longer figure: 3.14159 or 1,234,567.
    if (/[.,]/.test(before) && /\d/.test(codePointBefore(text, match.index - 1))) continue;
    if (/[.,]/.test(after) && /\d/.test(text.charAt(match.index + raw.length + 1))) continue;
    if (DATE_FIRST.test(raw) || DATE_LAST.test(raw) || IPV4.test(raw) || DECIMAL.test(raw))
      continue;

    const plus = /^[+＋]/.test(raw);
    let digits = raw.replace(/\D/g, '');
    const international = plus || digits.startsWith('00');
    if (!plus && international) digits = digits.slice(2);
    // +44 (0)20 …: the 0 in brackets is only dialled from inside the country.
    if (international && /\(0\)/.test(raw)) {
      const trunk = raw.indexOf('(0)');
      const digitsBefore = raw.slice(0, trunk).replace(/\D/g, '').length - (plus ? 0 : 2);
      digits = digits.slice(0, digitsBefore) + digits.slice(digitsBefore + 1);
    }
    if (digits.length < MIN_DIGITS || digits.length > MAX_DIGITS) continue;
    // A bare run of digits is more often an id or a timestamp than a phone number.
    const separated = /[^\d]/.test(raw);
    if (!separated && (digits.length < 10 || digits.length > 11)) continue;

    const written = raw.replace(/[ \t ]+/g, ' ').replace(/^＋/, '+');
    out.push({ written, digits, international });
  }
  return out;
}

/** The E.164 form, or null when the number cannot be written in it. */
export function toE164(
  phone: FoundPhone,
  countryCode: string,
  dropTrunkZero: boolean,
): string | null {
  let full: string;
  if (phone.international) full = phone.digits;
  else {
    if (!countryCode) return null;
    let national = phone.digits;
    if (dropTrunkZero && national.startsWith('0')) national = national.slice(1);
    // North American numbers are often written with their 1 already in front.
    if (countryCode === '1' && national.length === 11 && national.startsWith('1')) {
      national = national.slice(1);
    }
    full = `${countryCode}${national}`;
  }
  if (full.length < 8 || full.length > MAX_DIGITS || full.startsWith('0')) return null;
  return `+${full}`;
}

function cleanCountryCode(value: string): string {
  const trimmed = value.trim().replace(/^\+/, '');
  if (trimmed === '') return '';
  if (!/^[1-9]\d{0,2}$/.test(trimmed)) throw new ToolError(s.badCountryCode);
  return trimmed;
}

export function extractPhoneNumbers(text: string, options: PhoneOptions): PhoneResult {
  const countryCode = options.format === 'e164' ? cleanCountryCode(options.countryCode) : '';
  const found = findPhoneNumbers(text);
  if (found.length === 0) return { output: '', notice: { tone: 'info', text: s.noPhones } };

  const shown = found.map((phone) => {
    if (options.format === 'written') return { line: phone.written, converted: true };
    if (options.format === 'digits') {
      return { line: `${phone.international ? '+' : ''}${phone.digits}`, converted: true };
    }
    const e164 = toE164(phone, countryCode, options.dropTrunkZero);
    return { line: e164 ?? phone.written, converted: e164 !== null };
  });
  const kept = options.unique
    ? [...new Map(shown.map((item) => [item.line, item])).values()]
    : shown;
  const lines = kept.map((item) => item.line);
  const notConverted = kept.filter((item) => !item.converted).length;

  let notice = s.foundPhones(lines.length);
  if (notConverted > 0) {
    const needCode = !countryCode && found.some((phone) => !phone.international);
    notice = needCode
      ? s.foundPhonesNeedCode(lines.length, notConverted)
      : s.foundPhonesSomeLeft(lines.length, notConverted);
  }
  return { output: lines.join('\n'), notice: { tone: 'ok', text: notice } };
}
