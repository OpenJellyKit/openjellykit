import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'remove-empty-lines',
  category: 'text',
  title: 'Remove Empty Lines',
  description:
    'Delete blank lines, including ones that only hold spaces or tabs, and keep every line that has text on it.',
  intro:
    'Copying from emails, web pages and word processors leaves gaps between lines. This deletes every line that is empty or holds nothing but spaces and tabs, and tells you how many it removed.\n\nLines with text are left untouched, spacing and order included, and the line endings of your text are kept.',
  keywords: [
    'delete blank lines',
    'strip empty rows',
    'remove line breaks',
    'remove gaps',
    'compact text',
    'whitespace only lines',
  ],
  faq: [
    {
      q: 'Is a line with only spaces counted as empty?',
      a: 'Yes. Spaces, tabs and other blank Unicode characters do not count as content, so such lines are removed too.',
    },
    {
      q: 'Can I keep one blank line between paragraphs?',
      a: 'Not with this option, which removes all of them. Use find and replace with a regular expression if you need to reduce several blank lines to one.',
    },
  ],
  accepts: {
    kinds: ['textual'],
    maxFiles: 1,
    action: 'Drop blank lines',
    intent: 'edit',
    relevance: 25,
  },
  produces: { kinds: ['text/plain'] },
  preset: {
    of: 'text/text-cleaner',
    values: { removeEmpty: true, stripInvisible: false, trimLines: false, collapseSpaces: false },
  },
});
