import { field, type Fields, type FieldValue, type FieldValues } from '@/lib/fields';
import { s } from './strings';

type Values = Record<string, FieldValue>;
const finding =
  (...kinds: string[]) =>
  (values: Values) =>
    kinds.includes(String(values.find));
const e164Phones = (values: Values) => values.find === 'phones' && values.phoneFormat === 'e164';

export const fields = {
  // What to pull out. Each of the other extractor routes is this page opened on its own find.
  find: field.select(
    s.find,
    {
      emails: s.findEmails,
      urls: s.findUrls,
      hashtags: s.findHashtags,
      mentions: s.findMentions,
      numbers: s.findNumbers,
      phones: s.findPhones,
    },
    'emails',
  ),

  // Email addresses and links.
  order: field.segmented(
    s.order,
    { sorted: s.orderSorted, appearance: s.orderAppearance },
    'sorted',
    { when: finding('emails', 'urls') },
  ),

  // Hashtags and mentions: each listed once, with how often it appears.
  tallyOrder: field.segmented(
    s.order,
    { frequency: s.mostUsed, appearance: s.firstSeen, alpha: s.orderSorted },
    'frequency',
    { when: finding('hashtags', 'mentions') },
  ),
  counts: field.toggle(s.showCounts, true, {
    help: s.showCountsHelp,
    when: finding('hashtags', 'mentions'),
  }),
  mergeCase: field.toggle(s.mergeCase, true, {
    help: s.mergeCaseHelp,
    when: finding('hashtags', 'mentions'),
  }),

  // Numbers. Repeats are kept unless asked: a figure that appears twice counts twice in the sum.
  separators: field.segmented(
    s.separators,
    { comma: s.commaThousands, period: s.periodThousands, none: s.plainNumbers },
    'comma',
    { help: s.separatorsHelp, when: finding('numbers') },
  ),
  negatives: field.toggle(s.negatives, true, { help: s.negativesHelp, when: finding('numbers') }),
  numOrder: field.segmented(
    s.order,
    { appearance: s.orderAppearance, ascending: s.ascending, descending: s.descending },
    'appearance',
    { when: finding('numbers') },
  ),
  numUnique: field.toggle(s.unique, false, { when: finding('numbers') }),

  // Phone numbers.
  phoneFormat: field.segmented(
    s.phoneFormat,
    { written: s.asWritten, digits: s.digitsOnly, e164: s.e164 },
    'written',
    { when: finding('phones') },
  ),
  countryCode: field.text(s.countryCode, '', {
    placeholder: '44',
    inputMode: 'numeric',
    maxLength: 4,
    help: s.countryCodeHelp,
    when: e164Phones,
  }),
  dropTrunkZero: field.toggle(s.dropTrunkZero, true, {
    help: s.dropTrunkZeroHelp,
    when: e164Phones,
  }),

  // Email addresses, links and phone numbers are listed once each unless asked.
  unique: field.toggle(s.unique, true, { when: finding('emails', 'urls', 'phones') }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
export type Find = Options['find'];
