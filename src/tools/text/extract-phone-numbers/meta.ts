import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'extract-phone-numbers',
  category: 'text',
  title: 'Extract Phone Numbers',
  description:
    'Find phone numbers written in many styles in any text, remove duplicates and write them as typed, as digits or in E.164.',
  intro:
    "Paste e-mail signatures, a web page, a contact export or meeting notes and get every phone number in them, one per line. Brackets, spaces, hyphens, dots and slashes are all understood, as are + and 00 international prefixes.\n\nChoose E.164 to write each number as + country code and number with nothing in between, the form most contact tools and phone systems import. Give a country calling code and numbers written without one get it, with the leading 0 that many countries use dropped.\n\nNumbers are recognised by their shape, not checked against any country's numbering plan, so look over the list before you rely on it.",
  keywords: [
    'phone number extractor',
    'find telephone numbers',
    'e164 formatter',
    'normalize phone numbers',
    'contact numbers',
    'mobile numbers',
  ],
  related: [
    'text/extract-emails',
    'text/extract-urls',
    'text/extract-numbers',
    'text/extract-mentions',
    'text/word-counter',
  ],
  howItWorks: [
    'A phone number is 7 to 15 digits in groups separated by spaces, hyphens, dots, slashes or brackets, optionally starting with + or 00. A run of digits with no separators counts only when it is 10 or 11 digits long.',
    'Dates, IP addresses, decimals, and digits stuck to letters (a product code, an order id) are skipped.',
    'For E.164, a number written with + or 00 keeps its country code and loses a (0) written after it. A number without one gets the code you enter, minus a leading 0 unless you switch that off.',
    'Removing duplicates compares the numbers as written out, so in E.164 the same number typed two different ways appears once.',
  ],
  faq: [
    {
      q: 'Does it check that a number is real or reachable?',
      a: 'No. It recognises numbers by their shape and has no numbering-plan data, so a well-formed but unused number is listed, and an unusual format may be missed. It never dials or looks anything up.',
    },
    {
      q: 'Why are some numbers left as written in E.164 mode?',
      a: 'A number with no country code needs one from you: enter it in the country calling code box. A number that would be longer than 15 digits, the E.164 maximum, is also left as written, and the note under the result says how many.',
    },
    {
      q: 'Are extensions kept?',
      a: 'No. A number followed directly by letters, such as x123, is skipped, and the word "ext" ends the number before it. Add extensions back by hand if you need them.',
    },
    {
      q: 'How much text can it take?',
      a: 'Up to 2 MB of text at a time. It is processed in your browser and nothing is uploaded.',
    },
  ],
  accepts: {
    kinds: ['textual'],
    maxFiles: 1,
    action: 'Find phone numbers',
    intent: 'extract',
    relevance: 20,
  },
  produces: { kinds: ['text/plain'] },
  limits: { maxTextBytes: 2 * 1024 * 1024 },
  preset: { of: 'text/extract-emails', values: { find: 'phones' } },
});
