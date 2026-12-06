import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'markdown-preview',
  category: 'text',
  title: 'Markdown Preview',
  description:
    'Drop or paste a Markdown file and read it rendered full width, with tables, task lists and code blocks styled like a README.',
  intro:
    'Got a README, a changelog or notes in Markdown and want to read them properly rather than as raw symbols? Drop the .md file here, open it or paste its text, and it is shown rendered across the whole width of the page.\n\nTables, task lists, strikethrough, quotes and code blocks are styled the way code hosting sites show them. Raw HTML in the file is cleaned before it is displayed, so a document from someone else cannot run scripts here. Switch to Split or Write at any time to edit what you are reading.',
  keywords: [
    'md viewer',
    'readme viewer',
    'render markdown',
    'open md file',
    'markdown reader',
    'view changelog',
  ],
  faq: [
    {
      q: 'Is the file uploaded to show the preview?',
      a: 'No. The file is read and rendered in your browser, and nothing is sent anywhere. Images that the Markdown points at on other websites are not loaded.',
    },
    {
      q: 'Does it look exactly like GitHub?',
      a: 'It is close but not identical: headings, tables, lists, quotes and code blocks follow the same conventions, but code is not syntax-highlighted and emoji shortcodes such as :tada: are left as text.',
    },
    {
      q: 'Which files can I open?',
      a: 'Markdown files (.md, .markdown) of up to 2 MB. A plain .txt file opens too if you start from the Markdown Editor.',
    },
  ],
  accepts: {
    kinds: ['text/markdown'],
    maxFiles: 1,
    action: 'Preview',
    intent: 'inspect',
    relevance: 75,
    bestFor: ['text/markdown'],
    text: ['markdown'],
  },
  preset: { of: 'text/markdown-editor', values: { view: 'preview' } },
});
