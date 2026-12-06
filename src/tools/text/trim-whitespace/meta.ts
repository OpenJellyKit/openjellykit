import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'trim-whitespace',
  category: 'text',
  title: 'Trim Whitespace',
  description:
    'Remove the spaces and tabs at the start and end of every line, leaving the words and the spacing between them alone.',
  intro:
    'Indented pastes, padded spreadsheet cells and code copied from a chat often carry spaces or tabs at the edges of each line. They are invisible on screen but break lookups, comparisons and imports.\n\nThis trims both ends of every line, including non-breaking and full-width spaces, and leaves the space between words exactly as it was. Empty lines stay where they are.',
  keywords: [
    'strip spaces',
    'remove leading spaces',
    'remove trailing spaces',
    'trailing whitespace',
    'unindent',
    'rtrim',
    'ltrim',
  ],
  faq: [
    {
      q: 'Does it change the spaces between words?',
      a: 'No. Only spaces and tabs at the very start and very end of a line are removed. Turn on "Collapse repeated spaces" if you also want double spaces inside lines reduced to one.',
    },
    {
      q: 'Which kinds of space count?',
      a: 'Ordinary spaces, tabs, non-breaking spaces, full-width ideographic spaces, the other Unicode space characters and a stray byte-order mark.',
    },
  ],
  accepts: {
    kinds: ['textual'],
    maxFiles: 1,
    action: 'Trim each line',
    intent: 'edit',
    relevance: 15,
  },
  produces: { kinds: ['text/plain'] },
  preset: {
    of: 'text/text-cleaner',
    values: { trimLines: true, stripInvisible: false, collapseSpaces: false, removeEmpty: false },
  },
});
