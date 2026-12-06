import { pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

/** Every word this tool shows. Use them as s.<key>; lint rejects text written anywhere else. */
export const s = defineStrings('business/iban-validator', {
  inputLabel: 'IBAN',
  placeholder: 'Paste an IBAN, or several, one per line',
  sample:
    'GB82 WEST 1234 5698 7654 32\nDE89 3704 0044 0532 0130 00\nFR76 3000 6000 0112 3456 7890 189',
  resultTitle: 'Check',
  emptyHint: 'Paste an IBAN to check its length, check digits and parts.',

  valid: 'Valid IBAN',
  invalid: 'Not a valid IBAN',
  validSummary: (country: string) => `This is a well-formed ${country} IBAN.`,
  invalidSummary: (reason: string) => `Not valid: ${reason}`,
  manySummary: (valid: number, total: number) =>
    `${valid} of ${pluralize(total, 'IBAN')} ${valid === 1 ? 'is' : 'are'} valid.`,

  status: 'Status',
  country: 'Country',
  electronic: 'Electronic format',
  print: 'Print format',
  checkDigits: 'Check digits',
  checkDigitsWrong: (found: string, expected: string) =>
    `${found}, but the rest of the number needs ${expected}`,
  length: 'Length',
  lengthOf: (found: number, expected: number) => `${found} of ${expected} characters`,
  lengthFound: (found: number) => pluralize(found, 'character'),
  nationalPart: 'National account number (BBAN)',
  parts: 'Parts',
  roleBank: 'Bank code',
  roleBranch: 'Branch or sort code',
  roleAccount: 'Account number',
  roleCheck: 'National check digits',
  roleType: 'Account type',
  roleOther: 'Other',
  results: 'Results',
  columnIban: 'IBAN',
  columnCountry: 'Country',
  columnResult: 'Result',
  ok: 'Valid',
  unknownCountryName: (code: string) => `Unknown (${code})`,

  reasonEmpty: 'there is nothing to check.',
  reasonBadCharacter: (character: string) =>
    `“${character}” cannot appear in an IBAN, which holds only letters A–Z and digits.`,
  reasonTooShort: 'an IBAN is at least 15 characters long.',
  reasonTooLong: 'an IBAN is at most 34 characters long.',
  reasonNoCountry: 'an IBAN starts with a two-letter country code, then two digits.',
  reasonUnknownCountry: (code: string) => `“${code}” is not a country that issues IBANs.`,
  reasonWrongLength: (country: string, found: number, expected: number) =>
    `a ${country} IBAN has ${expected} characters, and this one has ${found}.`,
  reasonCheckDigits:
    'the check digits do not match the rest of the number. A character is probably mistyped or two are swapped.',
  reasonBbanFormat: (part: string) =>
    `the ${part.toLowerCase()} is not in the form this country uses (digits where letters belong, or the reverse).`,

  existsNote:
    'A valid IBAN is well-formed, not proven to exist: the check catches typing mistakes, but only the bank can confirm that the account is open and whose it is.',
  noLayoutNote: (country: string) =>
    `The length and check digits are checked for ${country}. Its national part is not broken down here.`,
  tooManyLines: (max: number) => `Paste at most ${max} IBANs at a time.`,
});
