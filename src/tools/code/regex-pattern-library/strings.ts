import { formatNumber } from '@/lib/format';
import { defineStrings, plural } from '@/lib/strings';

/** Every word this tool shows. Use them as s.<key>; lint rejects text written anywhere else. */
export const s = defineStrings('code/regex-pattern-library', {
  pattern: 'Pattern',
  mode: 'Try it',
  find: 'Find in text',
  lines: 'Check each line',
  modeHelp: 'Check each line tests whether a whole line is one valid value, as a form field would.',
  inputLabel: 'Text to try',
  inputPlaceholder: 'Paste text, or one value per line',
  sample:
    'Contact: dana.whitfield@example.org or +442071838750, site https://shop.example.com/sale?item=42.\nServer 192.168.10.254 (not 256.1.1.1) went down at 23:59:07 on 2026-02-28.\nTheme colours #1E90FF, #fff and #12345 (too short), order ID 3f2b9c1e-8a4d-4c1b-9e2f-7d6a5b4c3e21.\nShip to SW1A 1AA, M5V 3L9 or 90210-1234.',
  emptyHint: 'Choose a pattern, then paste text to see what it finds.',
  regex: 'Regex',
  literal: 'As a JavaScript literal',
  flags: 'Flags',
  noFlags: 'none',
  matches: 'What it matches',
  limits: 'What it does not check',
  matchesInContext: 'Matches in context',
  textTooLongToHighlight: 'The text is long, so only the table of matches is shown.',
  firstMatches: (count: number) => `First ${formatNumber(count, 0)} matches`,
  allMatches: 'Matches',
  position: 'Position',
  match: 'Match',
  line: 'Line',
  value: 'Value',
  result: 'Result',
  valid: 'Matches',
  invalid: 'Does not match',
  firstLines: (count: number) => `First ${formatNumber(count, 0)} lines`,
  allLines: 'Lines',
  noMatches: 'No matches.',
  found: (count: number) =>
    plural(count, { one: '1 match.', other: `${formatNumber(count, 0)} matches.` }),
  linesValid: (valid: number, total: number) =>
    plural(total, {
      one: `${formatNumber(valid, 0)} of 1 line matches.`,
      other: `${formatNumber(valid, 0)} of ${formatNumber(total, 0)} lines match.`,
    }),
  noLines: 'There are no non-empty lines to check.',
  tooSlow: 'Checking this text took too long and was stopped.',
  tooSlowDetail: 'Try a shorter text, or check fewer lines at a time.',

  emailName: 'Email address',
  emailMatches:
    'A local part of 1 to 64 letters, digits and . _ % + -, an @, then a domain of labels separated by dots and ending in a letters-only top-level domain of 2 to 63 characters. Each label is 1 to 63 characters and does not start or end with a hyphen.',
  emailLimits:
    'Quoted local parts, IP-address domains and non-ASCII addresses are not accepted, and it cannot tell whether the mailbox exists. Only sending a message proves that.',
  urlName: 'Web address (http or https)',
  urlMatches:
    'http:// or https://, a host name of letters, digits and hyphens separated by dots, an optional port, then an optional path, query and fragment. Trailing punctuation such as a full stop or closing bracket is left out of the match.',
  urlLimits:
    'Other schemes, user names in the address, IPv6 hosts and non-ASCII host names are not matched, and nothing checks that the site exists.',
  ipv4Name: 'IPv4 address',
  ipv4Matches:
    'Four numbers from 0 to 255 separated by dots, such as 192.168.0.1, with no leading zeros.',
  ipv4Limits:
    'Special ranges (private, loopback, broadcast) are accepted like any other, and a CIDR suffix such as /24 is not part of the match.',
  isoDateName: 'Date (ISO 8601, YYYY-MM-DD)',
  isoDateMatches:
    'A four-digit year, a month from 01 to 12 and a day from 01 to 31, joined by hyphens.',
  isoDateLimits:
    'It does not know how long each month is, so 2026-02-30 passes. Check the date with a date library after matching.',
  timeName: 'Time (24-hour, HH:MM or HH:MM:SS)',
  timeMatches: 'Hours 00 to 23 and minutes 00 to 59, with optional seconds 00 to 59.',
  timeLimits: 'Leap seconds (:60), fractions of a second and time zones are not matched.',
  hexColorName: 'Hex color',
  hexColorMatches:
    'A # followed by 3, 4, 6 or 8 hex digits: the #rgb, #rgba, #rrggbb and #rrggbbaa forms CSS accepts.',
  hexColorLimits:
    'Five- or seven-digit forms are rejected, as CSS rejects them. Named colors are not matched.',
  uuidName: 'UUID',
  uuidMatches: 'Thirty-two hex digits in the 8-4-4-4-12 grouping, in either case.',
  uuidLimits:
    'Any version and variant is accepted, including the nil UUID. Braces and URN prefixes are not part of the match.',
  e164Name: 'Phone number (E.164)',
  e164Matches:
    'A + and then 7 to 15 digits with no spaces, the first digit not 0: the international format used by SMS and telephony APIs.',
  e164Limits:
    'It does not know which country codes exist or how long numbers are in each country. Numbers written with spaces or brackets must be normalised first.',
  usZipName: 'US ZIP code',
  usZipMatches: 'Five digits, optionally followed by a hyphen and four more (ZIP+4).',
  usZipLimits: 'Any five digits pass; it does not check that the ZIP code is in use.',
  ukPostcodeName: 'UK postcode',
  ukPostcodeMatches:
    'The outward code (one or two letters, a digit, and optionally a letter or digit), an optional space, then a digit and two letters. Case is ignored. GIR 0AA is accepted too.',
  ukPostcodeLimits:
    'It checks the shape, not the letters allowed in each position, so a few impossible codes pass. It does not check that the postcode exists.',
  caPostalName: 'Canadian postal code',
  caPostalMatches:
    'Letter, digit, letter, an optional space, then digit, letter, digit, using only the letters Canada Post issues (no D, F, I, O, Q or U, and no W or Z first). Case is ignored.',
  caPostalLimits: 'It does not check that the code is assigned to an address.',
});
