import { defineTool } from '@/lib/tool';

/*
 * A preset: this route renders pdf/text-to-pdf with the values below as its
 * starting point. It has no code of its own.
 */
export default defineTool({
  slug: 'markdown-to-pdf',
  category: 'pdf',
  title: 'Markdown to PDF Converter',
  description:
    'Convert a Markdown file or notes into a tidy PDF with headings, lists, tables, code blocks, links and bookmarks.',
  intro:
    'Paste Markdown or open a .md file, such as a README, meeting notes or documentation, and get a formatted PDF: headings in a clear hierarchy, bulleted, numbered and task lists, tables with their column alignment, code blocks in a monospace font, block quotes and working links. Every heading becomes a bookmark in the PDF, so long documents are easy to move around in.\n\nImages written into the Markdown as data are included; for images that the Markdown names by file, add those files beside it. Images on the web are not downloaded, and the PDF is made entirely in your browser.',
  keywords: [
    'md to pdf',
    'readme to pdf',
    'github markdown',
    'gfm',
    'print markdown',
    'notes to pdf',
    'documentation pdf',
    'export markdown',
  ],
  faq: [
    {
      q: 'Which Markdown features are supported?',
      a: 'GitHub Flavored Markdown: headings, bold, italic, strikethrough, inline code, fenced code blocks, block quotes, bulleted, numbered and task lists, tables with alignment, horizontal rules, links and images. Raw HTML inside the Markdown is cleaned and its structure kept.',
    },
    {
      q: 'Why is an image missing from my PDF?',
      a: 'Images linked from the web are never fetched, so they are left out with a note. An image the Markdown names as a file, such as ![](diagram.png), is included when you add diagram.png under Images.',
    },
    {
      q: 'Can I choose the look of the PDF?',
      a: 'You can set the page size, orientation, margins, font size, line spacing and page numbers. The styling itself is fixed: a clean, readable document layout rather than a theme or your own CSS.',
    },
    {
      q: 'Is the text in the PDF selectable?',
      a: 'Yes. Text is embedded with a real font, so it can be searched and copied, and links can be clicked.',
    },
  ],
  accepts: {
    kinds: ['text/markdown'],
    maxFiles: 1,
    action: 'Convert to PDF',
    intent: 'convert',
    relevance: 70,
    bestFor: ['text/markdown'],
    text: ['markdown'],
  },
  produces: { kinds: ['application/pdf'] },
  preset: { of: 'pdf/text-to-pdf', values: { format: 'markdown' } },
});
