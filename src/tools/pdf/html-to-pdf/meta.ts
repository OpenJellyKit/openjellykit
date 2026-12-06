import { defineTool } from '@/lib/tool';

/*
 * A preset: this route renders pdf/text-to-pdf with the values below as its
 * starting point. It has no code of its own.
 */
export default defineTool({
  slug: 'html-to-pdf',
  category: 'pdf',
  title: 'HTML to PDF Converter',
  description:
    'Make a PDF from pasted HTML or an .html file, keeping its headings, paragraphs, lists, tables, images and links.',
  intro:
    'Paste HTML or open a saved web page, and this tool rebuilds its content as a PDF document: headings, paragraphs, bold and italic text, lists, tables, quotes, preformatted code, images embedded as data, and links that still work. The HTML is cleaned first, so scripts never run.\n\nThis keeps the structure and the text, not the styling: the page’s CSS, colours, fonts, columns and positioning are not applied, and nothing the page refers to is fetched from the web. For an exact copy of how a page looks on screen, use your browser’s own print-to-PDF instead.',
  keywords: [
    'webpage to pdf',
    'save html as pdf',
    'html file',
    'email template pdf',
    'convert web page',
    'html document',
    'offline html',
  ],
  faq: [
    {
      q: 'Will the PDF look like the page in my browser?',
      a: 'No, and that is deliberate. Stylesheets, inline styles, layout and web fonts are not applied. The PDF has the page’s content in a consistent document layout, which suits archiving and reading, not pixel-perfect copies.',
    },
    {
      q: 'Which images are included?',
      a: 'Images embedded in the HTML as data: URLs, and images whose file you add under Images. Images that point at web addresses are left out with a note, because this tool never fetches anything.',
    },
    {
      q: 'Is it safe to paste HTML from an unknown source?',
      a: 'Yes. The HTML is sanitised before it is read: scripts, event handlers, forms and embedded frames are removed, and only http, https and mailto links are kept as links.',
    },
    {
      q: 'Can I convert a whole website or a URL?',
      a: 'No. This tool works on HTML you paste or open from your device; it does not visit addresses. Save the page from your browser first, then open the .html file here.',
    },
  ],
  accepts: {
    kinds: ['text/html'],
    maxFiles: 1,
    action: 'Convert to PDF',
    intent: 'convert',
    relevance: 60,
    bestFor: ['text/html'],
    text: ['html'],
  },
  produces: { kinds: ['application/pdf'] },
  preset: { of: 'pdf/text-to-pdf', values: { format: 'html' } },
});
