import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'strip-html-tags',
  category: 'text',
  title: 'Strip HTML Tags',
  description:
    'Turn HTML source into readable plain text, keeping paragraphs, lists and table rows on their own lines and optionally the link addresses.',
  intro:
    'Paste the source of a web page, an email template or a CMS export and get the words without the markup. Entities such as &amp; and &eacute; become the characters they stand for, scripts and styles are dropped, and spacing is tidied the way a browser would show it.\n\nParagraphs and headings are kept apart by a blank line, list items get a dash or their number, and table cells are separated by tabs so they paste into a spreadsheet. Turn on link addresses to keep the destination of every link in brackets.',
  keywords: [
    'html to text',
    'remove tags',
    'remove markup',
    'plain text from html',
    'decode entities',
    'extract text',
    'clean html',
    'unformat',
  ],
  related: [
    'text/text-cleaner',
    'text/find-and-replace',
    'text/smart-quotes-to-straight',
    'text/word-counter',
    'text/remove-empty-lines',
  ],
  howItWorks: [
    'The HTML is read by the browser’s own parser into a detached document that is never shown. In it scripts do not run, images and other files are not loaded, and event handlers never fire.',
    'The text is then collected in reading order. Script, style, template, head, media and SVG content is skipped, and source white space is collapsed except inside pre blocks.',
    'Headings, paragraphs, lists and tables end with a blank line, other blocks and <br> with a line break. With line breaks off, all of these become single spaces.',
  ],
  faq: [
    {
      q: 'Is it safe to paste HTML from an untrusted page?',
      a: 'Yes. The markup is parsed into a separate document that is never displayed, so nothing in it runs or loads, and the result is plain text shown in a text box.',
    },
    {
      q: 'What happens to images?',
      a: 'They are dropped, including their alt text. Only text content is kept.',
    },
    {
      q: 'Is hidden text removed?',
      a: 'No. Text hidden with CSS or the hidden attribute is still part of the source, and this tool does not apply styles, so it is included.',
    },
    {
      q: 'How large can the HTML be?',
      a: 'Up to 5 MB of source, which covers very long pages. Everything happens in this browser tab.',
    },
  ],
  accepts: {
    kinds: ['text/html'],
    maxFiles: 1,
    action: 'Extract plain text',
    intent: 'extract',
    relevance: 40,
    bestFor: ['text/html'],
  },
  produces: { kinds: ['text/plain'] },
  limits: { maxTextBytes: 5 * 1024 * 1024 },
});
