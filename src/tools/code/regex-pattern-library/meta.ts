import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'regex-pattern-library',
  category: 'code',
  title: 'Regex Pattern Library',
  description:
    'Tested regular expressions for emails, URLs, IPv4, dates, times, hex colors, UUIDs and postcodes, each explained, with a box to try it.',
  intro:
    'Pick a common pattern and get a regular expression you can copy straight into JavaScript, along with a plain account of what it accepts and, just as important, what it does not check. Every pattern here was written for this page and is covered by tests of values it must accept and values it must reject.\n\nPaste your own text to see what the pattern finds, or switch to Check each line to test a list of values one by one, the way a form field would.',
  keywords: [
    'common regex',
    'regex examples',
    'email regex',
    'url regex',
    'ip address regex',
    'date regex',
    'postcode regex',
    'zip code regex',
    'hex color regex',
    'uuid regex',
    'phone number regex',
    'validation pattern',
  ],
  related: [
    'code/regex-tester',
    'code/regex-match-extractor',
    'code/regex-escape',
    'code/regex-splitter',
  ],
  flags: { needsWorker: true },
  howItWorks: [
    'Find in text runs the pattern with the g flag and highlights every match. Check each line wraps it in ^(?: … )$ so that a line passes only if the whole line is one value.',
    'The patterns use no lookbehind, so they work in older Safari too, and none can backtrack exponentially. Long text is still checked in a background worker and stopped after five seconds.',
    'Each pattern lists what it does not check. A regular expression can confirm that a value is shaped right, never that an address, postcode or date really exists.',
  ],
  faq: [
    {
      q: 'Can I use these patterns in Python, PHP or Java?',
      a: 'Mostly yes. They use only features common to the major engines: classes, groups, alternation, counted repeats and \\b. Copy the Regex row and add the i flag where the Flags row lists it.',
    },
    {
      q: 'Why does the email pattern reject some valid addresses?',
      a: 'The full standard allows quoted names, comments and IP addresses that almost no real system accepts. This pattern matches the addresses people actually use and keeps false positives in text low. Confirm an address by sending to it.',
    },
    {
      q: 'Why did a five-digit number match the ZIP code pattern?',
      a: 'Any five digits standing alone have the shape of a ZIP code. In free text, look for context such as a state name, or use Check each line on a column you already know holds ZIP codes.',
    },
    {
      q: 'How much text can I try?',
      a: 'Up to 1 MB. Matches are highlighted in texts up to 100,000 characters; the tables show the first 200 matches or 500 lines.',
    },
  ],
  accepts: {
    kinds: ['textual'],
    maxFiles: 1,
    action: 'Find common patterns',
    intent: 'inspect',
    relevance: 5,
  },
  limits: { maxTextBytes: 1024 * 1024 },
});
