import { pluralize } from '@/lib/format';
import { defineStrings, plural } from '@/lib/strings';

export const s = defineStrings('text/extract-phone-numbers', {
  format: 'Write as',
  asWritten: 'As written',
  digitsOnly: 'Digits only',
  e164: 'E.164',
  countryCode: 'Country calling code',
  countryCodeHelp: 'Added to numbers written without one, e.g. 44 for the UK or 1 for the US.',
  dropTrunkZero: 'Drop a leading 0',
  dropTrunkZeroHelp:
    'Most countries write a 0 before national numbers that is not dialled from abroad.',
  unique: 'Remove repeats',
  inputLabel: 'Text',
  inputPlaceholder: 'Paste text, a signature block or a contact list',
  outputLabel: 'Phone numbers',
  noneFound: 'No phone numbers found.',
  badCountryCode: 'The country calling code must be 1 to 3 digits, such as 44 or 1.',
  found: (count: number) => `${pluralize(count, 'phone number')} found.`,
  foundSomeLeft: (count: number, left: number) =>
    `${pluralize(count, 'phone number')} found. ${pluralize(left, 'number')} could not be written in E.164 and ${plural(left, { one: 'is', other: 'are' })} shown as written.`,
  foundNeedCode: (count: number, left: number) =>
    `${pluralize(count, 'phone number')} found. ${pluralize(left, 'number')} without a country code ${plural(left, { one: 'is', other: 'are' })} shown as written: enter a country calling code to convert ${plural(left, { one: 'it', other: 'them' })}.`,
  sample:
    'Front desk: +44 20 7946 0958 (Mon to Fri)\nSales: 020 7946 0321, or from abroad 0044 20 7946 0321\nUS office: (415) 555-0142, fax 415.555.0199\nSupport line +1-800-555-0175, invoice no. 2024-11-30-77, order 12.50',
});
