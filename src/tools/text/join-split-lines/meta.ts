import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'join-split-lines',
  category: 'text',
  title: 'Join and Split Lines',
  description:
    'Join a list of lines into one line with a separator of your choice, or split text at a delimiter into one item per line.',
  intro:
    'Paste a column copied from a spreadsheet and get it back as one line, separated by commas, semicolons, tabs or any text you like: ready for an email, a search box or a list of values in code. Blank lines are skipped and stray spaces trimmed unless you say otherwise.\n\nSplit goes the other way. Give it a comma-separated list, a row of tags or a sentence joined with "and", choose what to split at, and each item lands on a line of its own. The delimiter is matched exactly as text, never as a pattern, so a full stop or a bar means just that character.',
  keywords: [
    'merge lines',
    'combine lines',
    'one line',
    'comma separated',
    'list to csv',
    'explode string',
    'implode',
    'delimiter',
    'separate by comma',
    'newline',
  ],
  related: [
    'text/add-prefix-suffix',
    'text/remove-empty-lines',
    'text/remove-duplicate-lines',
    'text/sort-lines',
    'text/word-wrap',
    'text/trim-whitespace',
  ],
  howItWorks: [
    'Joining splits the text at every line break (Windows, Unix or old Mac style), trims and drops empty lines if those options are on, then puts the separator between what is left.',
    'Splitting cuts the text at every occurrence of the delimiter and at the line breaks it already has, trims and drops empty items if asked, and writes one item per line.',
    'With escapes on, \\t means a tab, \\n a line break and \\\\ a backslash, in the separator and in the delimiter. Everything else is used as typed, spaces included.',
  ],
  faq: [
    {
      q: 'How do I make a comma-separated list from a column?',
      a: 'Paste the column, keep Join lines and the separator ", " (comma and space), and copy the result. Use "," without the space if the list is for a program that does not want spaces.',
    },
    {
      q: 'Can I split at a tab or at line breaks?',
      a: 'Yes. Type \\t to split at tabs. In join mode, \\n as the separator puts a line break between items, which with skipping and trimming on is a quick way to tidy a list.',
    },
    {
      q: 'Does the delimiter support regular expressions?',
      a: 'No. It is matched as plain text so that characters such as . | * mean themselves. Use the find and replace tool if you need a pattern.',
    },
  ],
  accepts: {
    kinds: ['text/plain', 'text/csv'],
    maxFiles: 1,
    action: 'Join or split lines',
    intent: 'edit',
    relevance: 20,
  },
  produces: { kinds: ['text/plain'] },
  limits: { maxTextBytes: 5 * 1024 * 1024 },
});
