import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'line-counter',
  category: 'text',
  title: 'Line Counter',
  description:
    'Count the lines in text or a file: total, non-empty and blank, with the longest line and the kind of line endings used.',
  intro:
    'Paste a list, a log or a file and see at once how many lines it holds, how many of them have content and how many are blank. The longest line is found and quoted, which helps when a format or a code style sets a maximum width.\n\nThe page also says whether the text ends with a line break and which line endings it uses (Unix LF, Windows CRLF or the old Mac CR), the usual reason two tools disagree about a line count.',
  keywords: [
    'count lines',
    'number of lines',
    'blank lines',
    'empty lines',
    'longest line',
    'line endings',
    'crlf',
    'wc -l',
    'list length',
  ],
  faq: [
    {
      q: 'Why is my count one higher than wc -l?',
      a: 'When a text ends with a line break, a text editor shows an empty line after it, and so does this count. The wc command counts line breaks instead, so it reports one fewer. The page tells you whether your text ends with a break.',
    },
    {
      q: 'Does a line with only spaces count as blank?',
      a: 'Yes. A line holding nothing but spaces or tabs is counted as blank, not as a line with content.',
    },
    {
      q: 'How is the longest line measured?',
      a: 'In characters as a reader sees them, so an emoji or an accented letter counts once. When several lines tie, the first of them is shown.',
    },
  ],
  accepts: {
    kinds: ['textual'],
    maxFiles: 1,
    action: 'Count lines',
    intent: 'inspect',
    relevance: 25,
  },
  preset: { of: 'text/text-analyzer', values: { report: 'lines' } },
});
