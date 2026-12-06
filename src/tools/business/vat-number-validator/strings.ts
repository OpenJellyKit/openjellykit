import { pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

/** Every word this tool shows. Use them as s.<key>; lint rejects text written anywhere else. */
export const s = defineStrings('business/vat-number-validator', {
  inputLabel: 'VAT number',
  placeholder: 'Paste a VAT number with its country code, or several, one per line',
  sample: 'DE 136 695 976\nFR40303265045\nGB 980 7806 84\nNL004495445B02\nIT00743110158',
  resultTitle: 'Check',
  emptyHint:
    'Paste a VAT number, starting with its country code, to check its format and check digits.',

  status: 'Status',
  country: 'Country',
  number: 'Number',
  expectedShape: 'Expected form',
  checkDigit: 'Check digit',
  results: 'Results',
  columnNumber: 'VAT number',
  columnCountry: 'Country',
  columnResult: 'Result',
  northernIreland: 'Northern Ireland',

  verdictValid: 'Format and check digit valid',
  verdictNoChecksum: 'Format valid',
  verdictBadChecksum: 'Check digit wrong',
  verdictBadFormat: 'Wrong format',
  verdictUnknown: 'Not recognised',
  checkPassed: 'Passes',
  checkFailed: 'Fails',
  checkNone: 'None for numbers of this kind',

  validSummary: (country: string) =>
    `A well-formed ${country} VAT number: the format and check digit are right.`,
  noChecksumSummary: (country: string) =>
    `The format is right for ${country}. Numbers of this kind have no check digit to test.`,
  badChecksumSummary: (country: string) =>
    `The format fits ${country}, but the check digit does not match: a digit is probably mistyped or two are swapped.`,
  badFormatSummary: (country: string, shape: string) =>
    `This is not the form of a ${country} VAT number, which looks like ${shape}.`,
  emptySummary: 'There is nothing to check.',
  badCharacterSummary: (character: string) =>
    `“${character}” cannot appear in a VAT number, which holds only letters and digits.`,
  noCountrySummary:
    'Start with the two-letter country code, as on an invoice: DE, FR, EL for Greece, GB or XI for Northern Ireland.',
  unknownCountrySummary: (code: string) =>
    `“${code}” is not the prefix of an EU, UK or Northern Ireland VAT number.`,
  ukPrefixSummary: 'UK VAT numbers start with GB (or XI for Northern Ireland), not UK.',
  manySummary: (valid: number, total: number) =>
    `${valid} of ${pluralize(total, 'number')} pass the format and check-digit test.`,

  belgiumPadded:
    'Old nine-digit Belgian numbers are read with a leading 0, as they are written today.',
  greecePrefix: 'Greek VAT numbers use the prefix EL, not GR. The number was checked as EL.',
  registrationNote:
    'This checks the form of the number only. Whether it is registered, and to whom, can only be confirmed by the tax authority: the EU’s VIES service for EU numbers, and HMRC for UK numbers.',
  tooManyLines: (max: number) => `Paste at most ${max} VAT numbers at a time.`,
});
