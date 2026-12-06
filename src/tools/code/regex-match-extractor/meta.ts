import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'regex-match-extractor',
  category: 'code',
  title: 'Regex Match Extractor',
  description:
    'Pull every match of a regular expression, or one capture group, out of a text as a list, CSV or JSON.',
  intro:
    'Paste a log, an export or a page of notes, write a JavaScript regular expression, and get back just the parts it matches: every email address, every order number, every hashtag. Take the whole match, one capture group by number or name, or all the groups at once as columns.\n\nThe result is one item per line, CSV ready for a spreadsheet, or a JSON array for code, with duplicates removed if you like. Up to 100,000 matches are extracted.',
  keywords: [
    'extract matches',
    'regex extract',
    'grep',
    'capture group',
    'extract emails',
    'pull out',
    'matchall',
    'find all',
    'regex to csv',
    'regex to json',
  ],
  related: [
    'code/regex-tester',
    'code/regex-splitter',
    'code/regex-pattern-library',
    'code/regex-escape',
    'text/remove-duplicate-lines',
  ],
  flags: { needsWorker: true },
  howItWorks: [
    'The pattern runs as a JavaScript regular expression with the g flag always on, so every match is found, left to right.',
    'Whole match takes the full text matched; One group takes a numbered or named group; All groups gives one column per group, left empty (or null in JSON) where a group did not take part.',
    'Matching happens in a background worker. A pattern that runs for more than three seconds is stopped, so a runaway expression cannot freeze the page.',
    'Remove duplicates keeps the first time each value appears, in the original order.',
  ],
  faq: [
    {
      q: 'Which regular expression syntax does it use?',
      a: 'JavaScript’s, as built into your browser: named groups, lookahead, \\p{…} classes with the u flag and lookbehind in current browsers. It is close to PCRE and Python for everyday patterns.',
    },
    {
      q: 'How do I extract only part of each match?',
      a: 'Put that part in parentheses and choose One group. For example (\\d{4})-\\d\\d-\\d\\d with group 1 gives just the year of each date. Named groups like (?<year>\\d{4}) can be chosen by name.',
    },
    {
      q: 'What happens with values that contain commas or line breaks?',
      a: 'In CSV they are quoted, with inner quotes doubled, so a spreadsheet reads them as one cell. In JSON they are escaped. In Lines output they are written as they are, so prefer CSV or JSON for such data.',
    },
    {
      q: 'Is there a limit?',
      a: 'Text up to 5 MB, and the first 100,000 matches. If the limit is reached the tool says so, and you can narrow the pattern or split the text.',
    },
  ],
  accepts: {
    kinds: ['textual'],
    maxFiles: 1,
    action: 'Extract regex matches',
    intent: 'extract',
    relevance: 10,
  },
  produces: { kinds: ['text/plain', 'text/csv', 'application/json'] },
  limits: { maxTextBytes: 5 * 1024 * 1024 },
});
