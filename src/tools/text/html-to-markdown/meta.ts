import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'html-to-markdown',
  category: 'text',
  title: 'HTML To Markdown',
  description:
    'Convert HTML source into clean Markdown, with GitHub-style pipe tables and your choice of heading, bullet and code styles.',
  intro:
    'Paste the HTML of a page, an e-mail or a CMS export, or open an .html file, and get Markdown you can drop into a README, a wiki, a static site or a notes app.\n\nThe HTML is cleaned before it is converted: scripts, styles, event handlers, forms and frames are removed, so their contents never end up in your Markdown. Tables become GitHub pipe tables with their column alignment, and struck-through text becomes ~~strikethrough~~.',
  keywords: [
    'html to md',
    'convert html',
    'web page to markdown',
    'html cleaner',
    'gfm tables',
    'turndown',
  ],
  related: [
    'text/markdown-to-html',
    'text/markdown-editor',
    'text/markdown-preview',
    'text/markdown-formatter',
    'text/markdown-link-extractor',
  ],
  howItWorks: [
    'DOMPurify first removes anything that is not content: scripts, styles, event handlers, forms, frames and embedded objects.',
    'The cleaned HTML is converted by the Turndown library: headings, emphasis, links, images, lists, quotes and code blocks map to their Markdown forms, and Markdown characters in ordinary text are escaped.',
    'With GitHub Flavored Markdown on, a table becomes a pipe table. Its first row is the header, a cell spanning several columns is followed by empty cells, and line breaks inside a cell become <br>. With it off, tables are kept as HTML.',
  ],
  faq: [
    {
      q: 'What happens to elements Markdown has no syntax for?',
      a: 'Their text is kept and the element itself is dropped, so a <span> or <div> simply disappears around its contents. Tables are the exception when GitHub Flavored Markdown is off: they stay as HTML.',
    },
    {
      q: 'Can it convert a whole web page by its address?',
      a: 'No. It never fetches anything. Open the page, view its source or save it, and paste the HTML or open the saved file here.',
    },
    {
      q: 'Is there a size limit?',
      a: 'Up to 2 MB of HTML at a time, nested no more than 512 elements deep, which covers any ordinary page. Everything runs in your browser.',
    },
  ],
  accepts: {
    kinds: ['text/html'],
    maxFiles: 1,
    action: 'Convert to Markdown',
    intent: 'convert',
    relevance: 60,
    text: ['html'],
  },
  produces: { kinds: ['text/markdown'] },
  limits: { maxTextBytes: 2 * 1024 * 1024 },
});
