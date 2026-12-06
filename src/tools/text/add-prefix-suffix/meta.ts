import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'add-prefix-suffix',
  category: 'text',
  title: 'Add Prefix and Suffix to Lines',
  description:
    'Put the same text before and after every line, to quote a list, add bullets or commas, or wrap items in tags.',
  intro:
    'Turn a column of names copied from a spreadsheet into a quoted, comma-separated list for code or SQL; put "- " in front of every line to make a Markdown list; or wrap each line in a tag. Type what should go before each line and what should go after, and the result updates as you type.\n\nBlank lines can be left untouched so that gaps between groups stay gaps, and each line can be trimmed first so stray spaces do not end up inside your quotes. Escapes such as \\t let you add a tab.',
  keywords: [
    'prepend text',
    'append text',
    'each line',
    'quote lines',
    'add commas',
    'bullet list',
    'wrap lines',
    'line prefix',
    'line suffix',
  ],
  related: [
    'text/join-split-lines',
    'text/line-numbers',
    'text/find-and-replace',
    'text/trim-whitespace',
    'text/remove-empty-lines',
    'text/sort-lines',
  ],
  howItWorks: [
    'The text is split at every line break and each line becomes prefix + line + suffix. The line endings and a final newline are kept as they were.',
    'Lines that are empty or hold only spaces are left as they are unless you turn that option off.',
    'With escapes on, \\t in the prefix or suffix becomes a tab, \\n a line break and \\\\ a single backslash. Everything else is added exactly as typed.',
  ],
  faq: [
    {
      q: 'How do I turn a list into a quoted, comma-separated one?',
      a: 'Keep the starting prefix " and suffix ", then remove the comma from the last line. To get everything on one line as well, use the join lines tool afterwards.',
    },
    {
      q: 'Can I add a tab or a line break?',
      a: 'Yes. With escapes on, type \\t for a tab or \\n for a line break. Turn escapes off if you need the backslash and letter themselves.',
    },
    {
      q: 'Is there a limit on how much text it takes?',
      a: 'It takes up to 5 MB of text, which is hundreds of thousands of lines, and the prefix and suffix can each be up to 1,000 characters.',
    },
  ],
  accepts: {
    kinds: ['text/plain'],
    maxFiles: 1,
    action: 'Add text to each line',
    intent: 'edit',
    relevance: 15,
  },
  produces: { kinds: ['text/plain'] },
  limits: { maxTextBytes: 5 * 1024 * 1024 },
});
