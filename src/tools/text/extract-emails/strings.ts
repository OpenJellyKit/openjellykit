import { formatBytes, formatNumber, pluralize } from '@/lib/format';
import { defineStrings, plural } from '@/lib/strings';

export const s = defineStrings('text/extract-emails', {
  find: 'Find',
  findEmails: 'Email addresses',
  findUrls: 'Links',
  findHashtags: 'Hashtags',
  findMentions: 'Mentions',
  findNumbers: 'Numbers',
  findPhones: 'Phone numbers',
  unique: 'Remove duplicates',
  order: 'Order',
  orderSorted: 'A to Z',
  orderAppearance: 'As found',

  // Hashtags and mentions are counted, so their order can follow the counts.
  mostUsed: 'Most used',
  firstSeen: 'First seen',
  showCounts: 'Show counts',
  showCountsHelp: 'Adds how often each one appears, after a tab.',
  mergeCase: 'Ignore case',
  mergeCaseHelp: 'Counts #Travel and #travel as one tag, and @Alice and @alice as one handle.',

  separators: 'Number style',
  commaThousands: '1,234.5',
  periodThousands: '1.234,5',
  plainNumbers: '1234.5',
  separatorsHelp: 'How thousands and decimals are written in your text.',
  negatives: 'Read minus signs',
  negativesHelp: 'Off: −5 and -5 are listed as 5.',
  ascending: 'Smallest first',
  descending: 'Largest first',

  phoneFormat: 'Write as',
  asWritten: 'As written',
  digitsOnly: 'Digits only',
  e164: 'E.164',
  countryCode: 'Country calling code',
  countryCodeHelp: 'Added to numbers written without one, e.g. 44 for the UK or 1 for the US.',
  dropTrunkZero: 'Drop a leading 0',
  dropTrunkZeroHelp:
    'Most countries write a 0 before national numbers that is not dialled from abroad.',

  inputLabel: 'Text to search',
  inputPlaceholder: 'Paste text, a web page’s source, a CSV or an email thread',
  postsPlaceholder: 'Paste captions, posts, replies or a chat log',
  numbersPlaceholder: 'Paste text that contains numbers',
  phonesPlaceholder: 'Paste text, a signature block or a contact list',
  outputLabel: 'Found',
  hashtagsLabel: 'Hashtags',
  mentionsLabel: 'Handles',
  numbersLabel: 'Numbers',
  phonesLabel: 'Phone numbers',

  sample:
    'Hi team,\n\nThanks for coming to the launch review. Slides are at https://intranet.example.com/launch/review-deck?v=3 and the recording is on www.example.org/videos/launch.\n\nQuestions about pricing go to Maria Lopez <maria.lopez@example.com>; anything about the press release to press@example.org (cc: Jon.Park@Example.com). Please reply to maria.lopez@example.com by Friday.\n\nDocs: https://docs.example.com/guides/launch_(2026). Thanks!',
  hashtagsSample:
    'Golden hour on the harbour wall. #sunset #Travel #photography\n\nSecond day in Lisbon: tiles, trams and far too many pastéis de nata. #travel #Lisboa #foodie\n\nBack home and editing the shots. #Photography #sunset #lightroom #旅行',
  mentionsSample:
    'Huge thanks to @maria_codes and @devon.lee for the review, and to @Maria_Codes again for the fix.\n\nSlides are up, ping @events-team if the link breaks. Questions to hello@example.org.\n\nAlso on the fediverse: @nadia@fosstodon.org',
  numbersSample:
    'Q3 report, 2,450 orders shipped (up 12.5% on Q2). Refunds: -38 orders, worth -1,204.75 in total.\nAverage basket 46.20; the largest single order was 1,980.00 and the smallest 3.5.\nTemperature in the warehouse ranged from −2 to 19 degrees.',
  phonesSample:
    'Front desk: +44 20 7946 0958 (Mon to Fri)\nSales: 020 7946 0321, or from abroad 0044 20 7946 0321\nUS office: (415) 555-0142, fax 415.555.0199\nSupport line +1-800-555-0175, invoice no. 2024-11-30-77, order 12.50',

  foundEmails: (count: number, repeats: number) =>
    `${count === 1 ? '1 email address' : `${formatNumber(count, 0)} email addresses`}${
      repeats ? `, ${formatNumber(repeats, 0)} duplicate${repeats === 1 ? '' : 's'} removed` : ''
    }.`,
  foundUrls: (count: number, repeats: number) =>
    `${count === 1 ? '1 link' : `${formatNumber(count, 0)} links`}${
      repeats ? `, ${formatNumber(repeats, 0)} duplicate${repeats === 1 ? '' : 's'} removed` : ''
    }.`,
  noEmails: 'No email addresses found in this text.',
  noUrls: 'No links starting with http://, https:// or www. found in this text.',

  foundHashtags: (total: number, distinct: number) =>
    `${pluralize(total, 'hashtag')} found, ${formatNumber(distinct)} different.`,
  noHashtags: 'No hashtags found.',
  foundMentions: (total: number, distinct: number) =>
    `${pluralize(total, 'mention')} found, ${formatNumber(distinct)} different.`,
  noMentions: 'No @mentions found.',

  numbersSummary: (count: number, sum: string, average: string, min: string, max: string) =>
    `${pluralize(count, 'number')}. Sum ${sum}, average ${average}, smallest ${min}, largest ${max}.`,
  noNumbers: 'No numbers found.',

  foundPhones: (count: number) => `${pluralize(count, 'phone number')} found.`,
  foundPhonesSomeLeft: (count: number, left: number) =>
    `${pluralize(count, 'phone number')} found. ${pluralize(left, 'number')} could not be written in E.164 and ${plural(left, { one: 'is', other: 'are' })} shown as written.`,
  foundPhonesNeedCode: (count: number, left: number) =>
    `${pluralize(count, 'phone number')} found. ${pluralize(left, 'number')} without a country code ${plural(left, { one: 'is', other: 'are' })} shown as written: enter a country calling code to convert ${plural(left, { one: 'it', other: 'them' })}.`,
  noPhones: 'No phone numbers found.',
  badCountryCode: 'The country calling code must be 1 to 3 digits, such as 44 or 1.',

  // Numbers and phone numbers cost more per character to read than the other finds.
  tooMuchForNumbers: (size: number, limit: number) =>
    `That is ${formatBytes(size)} of text. Numbers are read from up to ${formatBytes(limit)} at a time.`,
  tooMuchForPhones: (size: number, limit: number) =>
    `That is ${formatBytes(size)} of text. Phone numbers are read from up to ${formatBytes(limit)} at a time.`,
  tooMuchDetail: 'Try a smaller piece of the text, or split it first.',
});
