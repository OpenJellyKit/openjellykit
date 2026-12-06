import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'regex-splitter',
  category: 'code',
  title: 'Regex Splitter',
  description:
    'Split text wherever a JavaScript regular expression matches and get the pieces as clean lines or a JSON array, trimmed if you like.',
  intro:
    'When a list is held together by inconsistent separators, such as commas with and without spaces, stray semicolons or runs of blank lines, a plain split leaves a mess. Give this tool a JavaScript regular expression for the separator and it cuts the text at every match.\n\nTrim each piece and drop the empty ones to tidy the result, keep the delimiters as items of their own when they carry meaning, and copy the pieces one per line or as a JSON array.',
  keywords: [
    'split string',
    'split text',
    'tokenize',
    'delimiter',
    'separator',
    'string split',
    'explode',
    'text to list',
    'split to json',
  ],
  related: [
    'code/regex-match-extractor',
    'code/regex-tester',
    'code/regex-escape',
    'text/remove-duplicate-lines',
    'text/sort-lines',
  ],
  flags: { needsWorker: true },
  howItWorks: [
    'Splitting follows JavaScript’s own String.split: an empty match at the very start, at the end or right after another match does not create a piece.',
    'Unlike String.split, capture groups in the pattern are not mixed into the result. Turn on Keep delimiters to list each whole delimiter between the pieces instead.',
    'Trimming happens before empty pieces are dropped, so a piece of only spaces counts as empty when both options are on.',
    'The split runs in a background worker and is stopped after three seconds, so a runaway pattern cannot freeze the page.',
  ],
  faq: [
    {
      q: 'How do I split on any run of whitespace?',
      a: 'Use \\s+ as the pattern. For blank lines between paragraphs use \\n\\s*\\n, and for commas or semicolons with optional spaces use \\s*[,;]\\s*.',
    },
    {
      q: 'How do I split a word into characters?',
      a: 'Use an empty group, (?:), as the pattern. Turn on Unicode (u) so that emoji and other characters outside the Basic Multilingual Plane stay whole.',
    },
    {
      q: 'Why use JSON output?',
      a: 'If a piece contains a line break, the Lines output cannot show where it ends. A JSON array keeps every piece exact and is ready to paste into code.',
    },
    {
      q: 'How large a text can I split?',
      a: 'Up to 5 MB. Larger text is refused with a message before anything runs.',
    },
  ],
  accepts: {
    kinds: ['textual'],
    maxFiles: 1,
    action: 'Split with a regex',
    intent: 'convert',
    relevance: 5,
  },
  produces: { kinds: ['text/plain', 'application/json'] },
  limits: { maxTextBytes: 5 * 1024 * 1024 },
});
