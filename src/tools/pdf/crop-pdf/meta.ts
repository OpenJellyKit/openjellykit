import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'crop-pdf',
  category: 'pdf',
  title: 'Crop PDF',
  description:
    'Trim the white margins off PDF pages automatically, or cut a set amount from each side, without redrawing them.',
  intro:
    'Cut away wide margins so a document reads better on a phone or e-reader, or trim scanner borders and printer marks. Choose To the content and each page is looked at for where its text and pictures are, then cropped to them with a little space left around; or choose By amounts and type how much to cut from the top, right, bottom and left.\n\nCropping sets the area viewers and printers show. Nothing is redrawn, so text stays selectable and sharp. The cut-off parts are hidden, not deleted: they stay in the file and could be shown again, so do not use cropping to remove anything private.',
  keywords: [
    'trim margins',
    'remove white space',
    'remove borders',
    'auto crop',
    'cut pdf',
    'crop box',
    'e-reader',
    'shrink margins',
  ],
  related: [
    'pdf/add-pdf-margins',
    'pdf/resize-pdf-pages',
    'pdf/rotate-pdf',
    'pdf/pdf-to-images',
    'pdf/split-pdf',
    'pdf/redact-pdf',
  ],
  flags: { heavy: true },
  howItWorks: [
    'Each PDF is opened in your browser; nothing is uploaded. Finding the content loads the PDF engine the first time.',
    'To the content draws every page at about 1000 pixels on its longer side and finds the smallest rectangle holding everything that is not white, then keeps the space you asked for around it.',
    'The crop is written as each page’s crop box. Sides are read as you see the page, even on pages stored turned. Several files come back together as a zip.',
  ],
  faq: [
    {
      q: 'Can I drag a box to choose the crop?',
      a: 'Not yet. Crop to the content finds the edges for you, and By amounts trims exact distances from each side. Pages with nothing on them are left as they are.',
    },
    {
      q: 'Is the cropped-off part deleted?',
      a: 'No. Like cropping in most PDF software, it is hidden but stays in the file, and some programs can show it again. To get rid of something sensitive, use a redaction tool instead.',
    },
    {
      q: 'Why are some pages cropped less than I expected?',
      a: 'With Same crop on every page, each side is trimmed only by what is blank on all pages, so one wide page holds the others back. Switch it off to crop every page to its own content. Grey scanner backgrounds count as content until you raise the blank tolerance.',
    },
    {
      q: 'How precise is the automatic crop?',
      a: 'Pages are examined at about 1000 pixels on their longer side, so an edge can be off by a fraction of a millimetre on A4. The space you keep around the content (3 mm by default) absorbs that.',
    },
    {
      q: 'Are there limits?',
      a: 'Each PDF can be up to 500 MB, with up to 20 files at once. Password-protected PDFs are refused with a message. Printer trim and bleed boxes are removed from cropped pages, since they no longer match.',
    },
  ],
  accepts: {
    kinds: ['application/pdf'],
    action: 'Crop',
    intent: 'edit',
    relevance: 45,
    demoteWhen: ['encrypted'],
  },
  produces: { kinds: ['application/pdf'] },
  limits: { maxInputBytes: 500 * 1024 * 1024, warnBytes: 100 * 1024 * 1024, maxFiles: 20 },
});
