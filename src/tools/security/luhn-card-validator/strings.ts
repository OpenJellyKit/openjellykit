import { pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

/** Every word this tool shows. Use them as s.<key>; lint rejects text written anywhere else. */
export const s = defineStrings('security/luhn-card-validator', {
  inputLabel: 'Card number',
  placeholder: '4111 1111 1111 1111',
  // Published test numbers that payment providers document for development; no real account.
  sample: '4111 1111 1111 1111\n5555 5555 5555 4444\n3782 822463 10005\n6011 1111 1111 1117',
  resultTitle: 'Check',
  emptyHint:
    'Type or paste a card number, or several, one per line. Spaces and dashes are ignored. Use test numbers: there is no need to enter a real card.',

  empty: 'Type a card number to check.',
  notDigits: (line: number) =>
    `Line ${line} contains something other than digits, spaces and dashes.`,
  tooLong: (line: number, max: number) =>
    `Line ${line} has more than ${max} digits, far more than any card number.`,
  tooManyLines: (max: number) => `Check at most ${max} numbers at a time.`,

  validSummary: (network: string) => `Passes the Luhn check · ${network}`,
  validNoNetwork: 'Passes the Luhn check',
  invalidSummary: 'Fails the Luhn check',
  manySummary: (valid: number, total: number) =>
    `${valid} of ${pluralize(total, 'number')} pass the Luhn check`,

  details: 'Details',
  number: 'Number',
  digits: 'Digits',
  digitCount: (count: number) => pluralize(count, 'digit'),
  network: 'Card network',
  unknownNetwork: 'Not recognised',
  lengthLabel: 'Length for this network',
  lengthOk: 'Matches',
  lengthWrong: (expected: string) => `Expected ${expected}`,
  lengthRange: (min: number, max: number) => `${min} to ${max} digits`,
  lengthList: (list: string) => `${list} digits`,
  or: ' or ',
  listJoin: ', ',
  luhn: 'Luhn checksum',
  pass: 'Pass',
  fail: 'Fail',
  checkDigit: 'Check digit',
  checkDigitOk: (digit: string) => `${digit} (correct)`,
  checkDigitWrong: (actual: string, expected: string) =>
    `${actual}, but the other digits need ${expected}`,
  industry: 'Industry (first digit)',

  table: 'Each number',
  colLine: 'Line',
  colNumber: 'Number',
  colLuhn: 'Luhn',
  colNetwork: 'Network',
  colLength: 'Length',

  passNote:
    'Passing the Luhn check means the digits are well-formed, nothing more. It does not show that the card exists, is active or belongs to anyone; only the card issuer can say that.',
  failNote:
    'The last digit is a checksum of the others. A failure usually means a digit was mistyped or two neighbouring digits were swapped.',
  lengthNote:
    'Card numbers are 12 to 19 digits long. This one is outside that range, so it is not a card number, though the Luhn check is still shown.',
  privacyNote:
    'The numbers are checked on this page and are not stored or sent. For testing, use the test numbers your payment provider publishes.',

  // Industry identifiers (ISO/IEC 7812 major industry identifier)
  mii0: 'ISO/TC 68 and other industry use',
  mii1: 'Airlines',
  mii2: 'Airlines, financial and future industry use',
  mii3: 'Travel and entertainment',
  mii4: 'Banking and financial',
  mii5: 'Banking and financial',
  mii6: 'Merchandising and banking',
  mii7: 'Petroleum and future industry use',
  mii8: 'Healthcare, telecommunications and future industry use',
  mii9: 'Assigned by national standards bodies',

  // Network names
  visa: 'Visa',
  mastercard: 'Mastercard',
  amex: 'American Express',
  discover: 'Discover',
  jcb: 'JCB',
  diners: 'Diners Club',
  unionpay: 'UnionPay',
  maestro: 'Maestro',
  mir: 'Mir',
  rupay: 'RuPay',
  troy: 'Troy',
  verve: 'Verve',
  uatp: 'UATP',
  dankort: 'Dankort',
});
