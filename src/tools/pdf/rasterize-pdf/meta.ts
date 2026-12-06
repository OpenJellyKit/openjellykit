import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'rasterize-pdf',
  category: 'pdf',
  title: 'Rasterize PDF Pages to Flat Images',
  description:
    'Flatten every page of a PDF into a picture at the resolution you choose, so its text, forms and layers can no longer be edited or copied.',
  intro:
    'Rasterizing turns each page into a single image and wraps the images back into a PDF. The pages look the same, but there is no text left to select, search or copy, no form field to change and no hidden layer to switch on. That makes it a common last step before sending a document you do not want edited, or one whose redactions must stay put.\n\nPick a resolution and a JPEG quality. Higher settings look sharper and make larger files, often much larger than the original. Everything is drawn in your browser, so the file is never uploaded.',
  keywords: [
    'flatten pdf',
    'pdf to image pdf',
    'make pdf uneditable',
    'non editable pdf',
    'remove text layer',
    'flatten form fields',
    'flatten annotations',
    'burn in redactions',
    'image only pdf',
    'print to image',
  ],
  related: [
    'pdf/redact-pdf',
    'pdf/pdf-to-images',
    'pdf/compress-pdf',
    'pdf/protect-pdf',
    'pdf/remove-pdf-metadata',
    'pdf/grayscale-pdf',
  ],
  flags: { heavy: true },
  howItWorks: [
    'Each page is drawn by the site’s own copy of pdf.js onto a canvas at the chosen resolution, including its form fields and comments as they are displayed.',
    'The canvas is saved as a JPEG at the chosen quality and placed on a new page of exactly the size the original page was shown at.',
    'Nothing else is carried over: no text layer, links, form fields, bookmarks, attachments or document properties.',
    'Pages that would need more than about 16.7 million pixels are drawn at the highest resolution that fits, the most an iPhone can draw.',
  ],
  faq: [
    {
      q: 'Is a rasterized PDF safe for redactions?',
      a: 'The text under a black box is gone, because only the picture of the page is kept. Check the result before sending it: anything visible on the page, including small or pale text, stays visible in the picture.',
    },
    {
      q: 'Why is the result larger than my original?',
      a: 'Text and vector drawings are tiny; pictures of them are not. Choose 100 or 150 DPI and a quality around 70 for smaller files, or run the result through a PDF compressor.',
    },
    {
      q: 'Can the text be recovered from the result?',
      a: 'Not as text. Someone could still run optical character recognition on the images, as with any scan, so rasterizing hides nothing that can be read on the page.',
    },
    {
      q: 'What happens to password-protected PDFs?',
      a: 'They are refused. Remove the password first with a PDF unlocking tool, then flatten the unlocked copy.',
    },
  ],
  accepts: {
    kinds: ['application/pdf'],
    action: 'Flatten to images',
    intent: 'protect',
    relevance: 20,
    demoteWhen: ['encrypted'],
  },
  produces: { kinds: ['application/pdf'] },
  limits: { maxInputBytes: 300 * 1024 * 1024, warnBytes: 60 * 1024 * 1024 },
});
