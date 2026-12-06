import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'pdf-to-html',
  category: 'pdf',
  title: 'PDF to HTML',
  description:
    'Turn the text of a PDF into a clean HTML page of headings and paragraphs, ready to edit or publish, with broken lines joined back up.',
  intro:
    'When the words of a PDF need to live on a web page, in a CMS or in an email, retyping them is slow and copying from a reader breaks every line in the wrong place. This tool reads the text layer, joins lines back into paragraphs, closes up words hyphenated at line ends, and marks text set clearly larger than the body as headings.\n\nThe result is one simple, standalone .html file per PDF with light styling you can delete. It is a starting point, not a facsimile: layout, columns, images, tables, links and fonts are not carried over, and scanned pages have no text to convert.',
  keywords: [
    'pdf to web page',
    'pdf to html converter',
    'pdf headings paragraphs',
    'pdf to cms',
    'republish pdf text',
    'pdf to semantic html',
    'extract paragraphs from pdf',
  ],
  related: [
    'pdf/pdf-to-text',
    'pdf/pdf-word-counter',
    'pdf/pdf-to-images',
    'image/image-to-text',
    'code/html-formatter',
  ],
  flags: { heavy: true },
  howItWorks: [
    'pdf.js, loaded from this site on first use, reads every string each page draws, with its position and font size.',
    'Strings on the same baseline become lines. Lines of a similar size that sit close together become a paragraph; a change of size or a wider gap starts a new one.',
    'The size most of the text is set in counts as body text. Short blocks at least 15% larger become headings, the largest size h1, the next h2, the rest h3, consistently across the document.',
    'All text is escaped before it is written, so nothing in the PDF can add markup or script to the page.',
  ],
  faq: [
    {
      q: 'Why is my layout not preserved?',
      a: 'The tool rebuilds the structure of the text, not the look of the page. Columns side by side are read straight across, and tables become paragraphs. For a picture of each page, use PDF to Images instead.',
    },
    {
      q: 'Why are some headings missed or some lines marked as headings?',
      a: 'Headings are guessed from font size alone. Headings set in bold at body size are not detected, and a short line of large text, such as a pull quote, may be marked as one. Turn headings off to get paragraphs only.',
    },
    {
      q: 'Is the HTML safe to open or publish?',
      a: 'Every piece of text from the PDF is escaped, and the file contains no scripts, links or external resources. It references nothing outside itself.',
    },
    {
      q: 'Does it work on scanned PDFs?',
      a: 'No. A scan stores pictures of pages, with no text to read. The tool tells you when it finds no text; Image to Text can recognise English print in page images.',
    },
  ],
  accepts: {
    kinds: ['application/pdf'],
    action: 'Convert to HTML',
    intent: 'convert',
    relevance: 30,
    demoteWhen: ['encrypted', 'scanned'],
  },
  produces: { kinds: ['text/html'] },
  limits: { maxInputBytes: 500 * 1024 * 1024, warnBytes: 100 * 1024 * 1024 },
});
