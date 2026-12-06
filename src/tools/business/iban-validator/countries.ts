/**
 * IBAN lengths by country, with the layout of the national part (the BBAN)
 * where it is worth breaking down. Lengths follow the ISO 13616 registry; a
 * country with no `parts` is checked for length and check digits only.
 *
 * Part kinds: `n` digits, `a` capital letters, `c` digits or capital letters.
 * Roles name what a part holds; the tool chooses the words.
 */

export type PartKind = 'n' | 'a' | 'c';
export type PartRole = 'bank' | 'branch' | 'account' | 'check' | 'type' | 'other';
export type BbanPart = { role: PartRole; length: number; kind: PartKind };

export type IbanCountry = {
  length: number;
  parts?: readonly BbanPart[];
};

const p = (role: PartRole, length: number, kind: PartKind): BbanPart => ({ role, length, kind });

export const IBAN_COUNTRIES: Readonly<Record<string, IbanCountry>> = {
  AD: { length: 24, parts: [p('bank', 4, 'n'), p('branch', 4, 'n'), p('account', 12, 'c')] },
  AE: { length: 23, parts: [p('bank', 3, 'n'), p('account', 16, 'n')] },
  AL: {
    length: 28,
    parts: [p('bank', 3, 'n'), p('branch', 4, 'n'), p('check', 1, 'n'), p('account', 16, 'c')],
  },
  AT: { length: 20, parts: [p('bank', 5, 'n'), p('account', 11, 'n')] },
  AZ: { length: 28, parts: [p('bank', 4, 'a'), p('account', 20, 'c')] },
  BA: {
    length: 20,
    parts: [p('bank', 3, 'n'), p('branch', 3, 'n'), p('account', 8, 'n'), p('check', 2, 'n')],
  },
  BE: { length: 16, parts: [p('bank', 3, 'n'), p('account', 7, 'n'), p('check', 2, 'n')] },
  BG: {
    length: 22,
    parts: [p('bank', 4, 'a'), p('branch', 4, 'n'), p('type', 2, 'n'), p('account', 8, 'c')],
  },
  BH: { length: 22, parts: [p('bank', 4, 'a'), p('account', 14, 'c')] },
  BI: { length: 27 },
  BR: { length: 29 },
  BY: { length: 28, parts: [p('bank', 4, 'c'), p('other', 4, 'n'), p('account', 16, 'c')] },
  CH: { length: 21, parts: [p('bank', 5, 'n'), p('account', 12, 'c')] },
  CR: { length: 22, parts: [p('other', 1, 'n'), p('bank', 3, 'n'), p('account', 14, 'n')] },
  CY: { length: 28, parts: [p('bank', 3, 'n'), p('branch', 5, 'n'), p('account', 16, 'c')] },
  CZ: { length: 24, parts: [p('bank', 4, 'n'), p('account', 16, 'n')] },
  DE: { length: 22, parts: [p('bank', 8, 'n'), p('account', 10, 'n')] },
  DJ: { length: 27 },
  DK: { length: 18, parts: [p('bank', 4, 'n'), p('account', 10, 'n')] },
  DO: { length: 28, parts: [p('bank', 4, 'c'), p('account', 20, 'n')] },
  EE: { length: 20, parts: [p('bank', 2, 'n'), p('account', 14, 'n')] },
  EG: { length: 29 },
  ES: {
    length: 24,
    parts: [p('bank', 4, 'n'), p('branch', 4, 'n'), p('check', 2, 'n'), p('account', 10, 'n')],
  },
  FI: { length: 18, parts: [p('bank', 3, 'n'), p('account', 11, 'n')] },
  FK: { length: 18 },
  FO: { length: 18, parts: [p('bank', 4, 'n'), p('account', 10, 'n')] },
  FR: {
    length: 27,
    parts: [p('bank', 5, 'n'), p('branch', 5, 'n'), p('account', 11, 'c'), p('check', 2, 'n')],
  },
  GB: { length: 22, parts: [p('bank', 4, 'a'), p('branch', 6, 'n'), p('account', 8, 'n')] },
  GE: { length: 22, parts: [p('bank', 2, 'a'), p('account', 16, 'n')] },
  GI: { length: 23, parts: [p('bank', 4, 'a'), p('account', 15, 'c')] },
  GL: { length: 18, parts: [p('bank', 4, 'n'), p('account', 10, 'n')] },
  GR: { length: 27, parts: [p('bank', 3, 'n'), p('branch', 4, 'n'), p('account', 16, 'c')] },
  GT: { length: 28, parts: [p('bank', 4, 'c'), p('account', 20, 'c')] },
  HN: { length: 28, parts: [p('bank', 4, 'a'), p('account', 20, 'n')] },
  HR: { length: 21, parts: [p('bank', 7, 'n'), p('account', 10, 'n')] },
  HU: {
    length: 28,
    parts: [p('bank', 3, 'n'), p('branch', 4, 'n'), p('check', 1, 'n'), p('account', 16, 'n')],
  },
  IE: { length: 22, parts: [p('bank', 4, 'a'), p('branch', 6, 'n'), p('account', 8, 'n')] },
  IL: { length: 23, parts: [p('bank', 3, 'n'), p('branch', 3, 'n'), p('account', 13, 'n')] },
  IQ: { length: 23, parts: [p('bank', 4, 'a'), p('branch', 3, 'n'), p('account', 12, 'n')] },
  IS: { length: 26, parts: [p('bank', 4, 'n'), p('account', 18, 'n')] },
  IT: {
    length: 27,
    parts: [p('check', 1, 'a'), p('bank', 5, 'n'), p('branch', 5, 'n'), p('account', 12, 'c')],
  },
  JO: { length: 30, parts: [p('bank', 4, 'a'), p('branch', 4, 'n'), p('account', 18, 'c')] },
  KW: { length: 30, parts: [p('bank', 4, 'a'), p('account', 22, 'c')] },
  KZ: { length: 20, parts: [p('bank', 3, 'n'), p('account', 13, 'c')] },
  LB: { length: 28, parts: [p('bank', 4, 'n'), p('account', 20, 'c')] },
  LC: { length: 32, parts: [p('bank', 4, 'a'), p('account', 24, 'c')] },
  LI: { length: 21, parts: [p('bank', 5, 'n'), p('account', 12, 'c')] },
  LT: { length: 20, parts: [p('bank', 5, 'n'), p('account', 11, 'n')] },
  LU: { length: 20, parts: [p('bank', 3, 'n'), p('account', 13, 'c')] },
  LV: { length: 21, parts: [p('bank', 4, 'a'), p('account', 13, 'c')] },
  LY: { length: 25 },
  MC: {
    length: 27,
    parts: [p('bank', 5, 'n'), p('branch', 5, 'n'), p('account', 11, 'c'), p('check', 2, 'n')],
  },
  MD: { length: 24, parts: [p('bank', 2, 'c'), p('account', 18, 'c')] },
  ME: { length: 22, parts: [p('bank', 3, 'n'), p('account', 13, 'n'), p('check', 2, 'n')] },
  MK: { length: 19, parts: [p('bank', 3, 'n'), p('account', 10, 'c'), p('check', 2, 'n')] },
  MN: { length: 20 },
  MR: { length: 27 },
  MT: { length: 31, parts: [p('bank', 4, 'a'), p('branch', 5, 'n'), p('account', 18, 'c')] },
  MU: { length: 30 },
  NI: { length: 28 },
  NL: { length: 18, parts: [p('bank', 4, 'a'), p('account', 10, 'n')] },
  NO: { length: 15, parts: [p('bank', 4, 'n'), p('account', 6, 'n'), p('check', 1, 'n')] },
  OM: { length: 23 },
  PK: { length: 24, parts: [p('bank', 4, 'a'), p('account', 16, 'c')] },
  PL: { length: 28, parts: [p('bank', 8, 'n'), p('account', 16, 'n')] },
  PS: { length: 29, parts: [p('bank', 4, 'a'), p('account', 21, 'c')] },
  PT: {
    length: 25,
    parts: [p('bank', 4, 'n'), p('branch', 4, 'n'), p('account', 11, 'n'), p('check', 2, 'n')],
  },
  QA: { length: 29, parts: [p('bank', 4, 'a'), p('account', 21, 'c')] },
  RO: { length: 24, parts: [p('bank', 4, 'a'), p('account', 16, 'c')] },
  RS: { length: 22, parts: [p('bank', 3, 'n'), p('account', 13, 'n'), p('check', 2, 'n')] },
  RU: { length: 33 },
  SA: { length: 24, parts: [p('bank', 2, 'n'), p('account', 18, 'c')] },
  SC: { length: 31 },
  SD: { length: 18 },
  SE: { length: 24, parts: [p('bank', 3, 'n'), p('account', 17, 'n')] },
  SI: { length: 19, parts: [p('bank', 5, 'n'), p('account', 8, 'n'), p('check', 2, 'n')] },
  SK: { length: 24, parts: [p('bank', 4, 'n'), p('account', 16, 'n')] },
  SM: {
    length: 27,
    parts: [p('check', 1, 'a'), p('bank', 5, 'n'), p('branch', 5, 'n'), p('account', 12, 'c')],
  },
  SO: { length: 23 },
  ST: { length: 25 },
  SV: { length: 28, parts: [p('bank', 4, 'a'), p('account', 20, 'n')] },
  TL: { length: 23 },
  TN: { length: 24, parts: [p('bank', 2, 'n'), p('branch', 3, 'n'), p('account', 15, 'c')] },
  TR: { length: 26, parts: [p('bank', 5, 'n'), p('other', 1, 'n'), p('account', 16, 'c')] },
  UA: { length: 29, parts: [p('bank', 6, 'n'), p('account', 19, 'c')] },
  VA: { length: 22, parts: [p('bank', 3, 'n'), p('account', 15, 'n')] },
  VG: { length: 24, parts: [p('bank', 4, 'a'), p('account', 16, 'n')] },
  XK: { length: 20, parts: [p('bank', 4, 'n'), p('account', 10, 'n'), p('check', 2, 'n')] },
  YE: { length: 30 },
};

export function countryOf(code: string): IbanCountry | undefined {
  return Object.prototype.hasOwnProperty.call(IBAN_COUNTRIES, code)
    ? IBAN_COUNTRIES[code]
    : undefined;
}
