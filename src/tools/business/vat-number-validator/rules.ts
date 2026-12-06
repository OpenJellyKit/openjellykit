/**
 * VAT number formats and check-digit rules of the EU member states, the UK and
 * Northern Ireland. Each rule takes the number without its country prefix,
 * already upper-cased and without separators.
 *
 * `check` returns true or false for a number the rule can verify, and null for
 * a valid format that has no published check digit (government departments in
 * the UK, French numbers with a letter key, Czech and Latvian numbers of
 * individuals).
 */
import { luhnValid, mod11_10Valid, mod97, weightedSum } from '@/engines/check-digits';

export type VatRule = {
  /** Example of the shape, for messages: "U12345678". */
  shape: string;
  pattern: RegExp;
  check: (body: string) => boolean | null;
};

function digit(text: string, index: number): number {
  return text.charCodeAt(index) - 48;
}

function sumOfDigits(value: number): number {
  return Math.floor(value / 10) + (value % 10);
}

function austria(body: string): boolean {
  const digits = body.slice(1);
  let sum = 0;
  for (let index = 0; index < 7; index += 1)
    sum += index % 2 === 0 ? digit(digits, index) : sumOfDigits(digit(digits, index) * 2);
  return (10 - ((sum + 4) % 10)) % 10 === digit(digits, 7);
}

function belgium(body: string): boolean {
  return 97 - (Number(body.slice(0, 8)) % 97) === Number(body.slice(8));
}

function bulgaria(body: string): boolean {
  if (body.length === 9) {
    let remainder = weightedSum(body, [1, 2, 3, 4, 5, 6, 7, 8]) % 11;
    if (remainder === 10) remainder = (weightedSum(body, [3, 4, 5, 6, 7, 8, 9, 10]) % 11) % 10;
    return remainder === digit(body, 8);
  }
  const last = digit(body, 9);
  const person = weightedSum(body, [2, 4, 8, 5, 10, 9, 7, 3, 6]) % 11;
  if ((person === 10 ? 0 : person) === last) return true;
  if (weightedSum(body, [21, 19, 17, 13, 11, 9, 7, 3, 1]) % 10 === last) return true;
  const other = 11 - (weightedSum(body, [4, 3, 2, 7, 6, 5, 4, 3, 2]) % 11);
  return other !== 10 && (other === 11 ? 0 : other) === last;
}

const CYPRUS_ODD = [1, 0, 5, 7, 9, 13, 15, 17, 19, 21];

function cyprus(body: string): boolean {
  let sum = 0;
  for (let index = 0; index < 8; index += 1)
    sum += index % 2 === 0 ? (CYPRUS_ODD[digit(body, index)] ?? 0) : digit(body, index);
  return String.fromCharCode(65 + (sum % 26)) === body[8];
}

function czechia(body: string): boolean | null {
  if (body.length === 8) {
    let check = (11 - (weightedSum(body, [8, 7, 6, 5, 4, 3, 2]) % 11)) % 11;
    if (check === 0) check = 1;
    return check % 10 === digit(body, 7);
  }
  if (body.length === 9 && body.startsWith('6')) {
    const sum = weightedSum(body.slice(1), [8, 7, 6, 5, 4, 3, 2]) % 11;
    return 9 - ((11 - sum) % 10) === digit(body, 8);
  }
  // A birth number: ten digits divisible by 11 (with one historic exception);
  // nine-digit birth numbers predate the check digit.
  if (body.length === 10) {
    const remainder = Number(body.slice(0, 9)) % 11;
    return (remainder === 10 ? 0 : remainder) === digit(body, 9);
  }
  return null;
}

function denmark(body: string): boolean {
  return weightedSum(body, [2, 7, 6, 5, 4, 3, 2, 1]) % 11 === 0;
}

function estonia(body: string): boolean {
  return weightedSum(body, [3, 7, 1, 3, 7, 1, 3, 7, 1]) % 10 === 0;
}

function greece(body: string): boolean {
  return (weightedSum(body, [256, 128, 64, 32, 16, 8, 4, 2]) % 11) % 10 === digit(body, 8);
}

const DNI_LETTERS = 'TRWAGMYFPDXBNJZSQVHLCKE';
const CIF_LETTERS = 'JABCDEFGHI';

function spain(body: string): boolean {
  const first = body[0] ?? '';
  const last = body[8] ?? '';
  if (/^\d{8}[A-Z]$/u.test(body)) return DNI_LETTERS[Number(body.slice(0, 8)) % 23] === last;
  if (/^[XYZ]\d{7}[A-Z]$/u.test(body)) {
    const number = Number(`${'XYZ'.indexOf(first)}${body.slice(1, 8)}`);
    return DNI_LETTERS[number % 23] === last;
  }
  if (/^[KLM]\d{7}[A-Z]$/u.test(body)) return DNI_LETTERS[Number(body.slice(1, 8)) % 23] === last;
  if (!/^[A-HJNP-SUVW]\d{7}[0-9A-J]$/u.test(body)) return false;
  let sum = 0;
  for (let index = 1; index <= 7; index += 1)
    sum += index % 2 === 1 ? sumOfDigits(digit(body, index) * 2) : digit(body, index);
  const check = (10 - (sum % 10)) % 10;
  const asDigit = String(check);
  const asLetter = CIF_LETTERS[check] ?? '';
  if ('ABEH'.includes(first)) return last === asDigit;
  if ('NPQRSW'.includes(first)) return last === asLetter;
  return last === asDigit || last === asLetter;
}

function finland(body: string): boolean {
  const remainder = weightedSum(body, [7, 9, 10, 5, 8, 4, 2]) % 11;
  if (remainder === 1) return false;
  return (remainder === 0 ? 0 : 11 - remainder) === digit(body, 7);
}

function france(body: string): boolean | null {
  const key = body.slice(0, 2);
  if (!/^\d{2}$/u.test(key)) return null;
  const siren = Number(body.slice(2));
  return (12 + 3 * (siren % 97)) % 97 === Number(key);
}

function hungary(body: string): boolean {
  return (10 - (weightedSum(body, [9, 7, 3, 1, 9, 7, 3]) % 10)) % 10 === digit(body, 7);
}

const IRELAND_LETTERS = 'WABCDEFGHIJKLMNOPQRSTUV';

function ireland(body: string): boolean {
  // The old style, 1X23456A, is the new 0234561A with its first digit moved.
  const modern = /^\d[A-Z+*]\d{5}[A-W]$/u.test(body)
    ? `0${body.slice(2, 7)}${body[0] ?? ''}${body[7] ?? ''}`
    : body;
  let sum = weightedSum(modern.slice(0, 7), [8, 7, 6, 5, 4, 3, 2]);
  const ninth = modern[8];
  if (ninth !== undefined) sum += 9 * 'WABCDEFGHI'.indexOf(ninth);
  return IRELAND_LETTERS[sum % 23] === modern[7];
}

function lithuania(body: string): boolean {
  const count = body.length - 1;
  let sum = 0;
  for (let index = 0; index < count; index += 1) sum += digit(body, index) * (1 + (index % 9));
  let remainder = sum % 11;
  if (remainder === 10) {
    sum = 0;
    for (let index = 0; index < count; index += 1)
      sum += digit(body, index) * (1 + ((index + 2) % 9));
    remainder = (sum % 11) % 10;
  }
  return remainder === digit(body, count);
}

function luxembourg(body: string): boolean {
  return Number(body.slice(0, 6)) % 89 === Number(body.slice(6));
}

function latvia(body: string): boolean | null {
  if (digit(body, 0) <= 3) return null;
  return weightedSum(body, [9, 1, 4, 8, 3, 10, 2, 5, 7, 6, 1]) % 11 === 3;
}

function malta(body: string): boolean {
  return 37 - (weightedSum(body, [3, 4, 6, 7, 8, 9]) % 37) === Number(body.slice(6));
}

function netherlands(body: string): boolean {
  const remainder = weightedSum(body.slice(0, 9), [9, 8, 7, 6, 5, 4, 3, 2]) % 11;
  if (remainder !== 10 && remainder === digit(body, 8)) return true;
  // Numbers issued to sole traders since 2020 use MOD 97 over the whole code.
  return mod97(`NL${body}`) === 1;
}

function poland(body: string): boolean {
  return weightedSum(body, [6, 5, 7, 2, 3, 4, 5, 6, 7]) % 11 === digit(body, 9);
}

function portugal(body: string): boolean {
  const check = 11 - (weightedSum(body, [9, 8, 7, 6, 5, 4, 3, 2]) % 11);
  return (check > 9 ? 0 : check) === digit(body, 8);
}

function romania(body: string): boolean {
  const weights = [7, 5, 3, 2, 1, 7, 5, 3, 2].slice(10 - body.length);
  return ((weightedSum(body, weights) * 10) % 11) % 10 === digit(body, body.length - 1);
}

function slovenia(body: string): boolean {
  const check = 11 - (weightedSum(body, [8, 7, 6, 5, 4, 3, 2]) % 11);
  if (check === 11) return false;
  return (check === 10 ? 0 : check) === digit(body, 7);
}

function slovakia(body: string): boolean {
  return Number(body) % 11 === 0;
}

function sweden(body: string): boolean {
  return luhnValid(body.slice(0, 10));
}

function unitedKingdom(body: string): boolean | null {
  if (body.startsWith('GD') || body.startsWith('HA')) return null;
  const sum = weightedSum(body, [8, 7, 6, 5, 4, 3, 2]) + Number(body.slice(7, 9));
  return sum % 97 === 0 || (sum + 55) % 97 === 0;
}

export const VAT_RULES: Readonly<Record<string, VatRule>> = {
  AT: { shape: 'U12345678', pattern: /^U\d{8}$/u, check: austria },
  BE: { shape: '0123456789', pattern: /^[01]\d{9}$/u, check: belgium },
  BG: { shape: '123456789', pattern: /^\d{9,10}$/u, check: bulgaria },
  CY: { shape: '12345678X', pattern: /^[013-59]\d{7}[A-Z]$/u, check: cyprus },
  CZ: { shape: '12345678', pattern: /^\d{8,10}$/u, check: czechia },
  DE: { shape: '123456789', pattern: /^[1-9]\d{8}$/u, check: mod11_10Valid },
  DK: { shape: '12345678', pattern: /^[1-9]\d{7}$/u, check: denmark },
  EE: { shape: '101234567', pattern: /^10\d{7}$/u, check: estonia },
  EL: { shape: '123456789', pattern: /^\d{9}$/u, check: greece },
  ES: { shape: 'X1234567X', pattern: /^[A-Z0-9]\d{7}[A-Z0-9]$/u, check: spain },
  FI: { shape: '12345678', pattern: /^\d{8}$/u, check: finland },
  FR: {
    shape: '12345678901',
    pattern: /^[0-9A-HJ-NP-Z]{2}\d{9}$/u,
    check: france,
  },
  HR: { shape: '12345678901', pattern: /^\d{11}$/u, check: mod11_10Valid },
  HU: { shape: '12345678', pattern: /^\d{8}$/u, check: hungary },
  IE: {
    shape: '1234567T',
    pattern: /^(\d{7}[A-W][A-IW]?|\d[A-Z+*]\d{5}[A-W])$/u,
    check: ireland,
  },
  IT: { shape: '12345678901', pattern: /^\d{11}$/u, check: luhnValid },
  LT: { shape: '123456715', pattern: /^(\d{7}1\d|\d{10}1\d)$/u, check: lithuania },
  LU: { shape: '12345678', pattern: /^\d{8}$/u, check: luxembourg },
  LV: { shape: '12345678901', pattern: /^\d{11}$/u, check: latvia },
  MT: { shape: '12345678', pattern: /^[1-9]\d{7}$/u, check: malta },
  NL: { shape: '123456789B01', pattern: /^\d{9}B\d{2}$/u, check: netherlands },
  PL: { shape: '1234567890', pattern: /^\d{10}$/u, check: poland },
  PT: { shape: '123456789', pattern: /^[1-9]\d{8}$/u, check: portugal },
  RO: { shape: '12345678', pattern: /^[1-9]\d{1,9}$/u, check: romania },
  SE: { shape: '123456789001', pattern: /^\d{10}01$/u, check: sweden },
  SI: { shape: '12345678', pattern: /^[1-9]\d{7}$/u, check: slovenia },
  SK: { shape: '1234567890', pattern: /^[1-9]\d[2-47-9]\d{7}$/u, check: slovakia },
  GB: {
    shape: '123456789',
    pattern: /^(\d{9}|\d{12}|GD[0-4]\d{2}|HA[5-9]\d{2})$/u,
    check: unitedKingdom,
  },
  XI: {
    shape: '123456789',
    pattern: /^(\d{9}|\d{12}|GD[0-4]\d{2}|HA[5-9]\d{2})$/u,
    check: unitedKingdom,
  },
};

export function ruleFor(code: string): VatRule | undefined {
  return Object.prototype.hasOwnProperty.call(VAT_RULES, code) ? VAT_RULES[code] : undefined;
}
