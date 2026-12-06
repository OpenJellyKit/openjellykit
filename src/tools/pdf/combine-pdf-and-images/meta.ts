import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'combine-pdf-and-images',
  category: 'pdf',
  title: 'Combine PDF and Images into One PDF',
  description:
    'Combine PDFs and JPG, PNG or WebP images into one PDF in the order you set, with image pages sized to match the documents.',
  intro:
    'A signed form plus a photo of the receipt, a report plus the scans that go with it, a slide handout with a diagram saved as PNG: drop the PDFs and the pictures together, put them in order with the move up and move down buttons, and get one PDF back.\n\nThe pages of each PDF are copied as they are, so their text stays selectable. Each image gets a page of its own, the same size as the PDF page before it unless you choose A4, US Letter or a page exactly the image’s size, and it is fitted inside with its proportions kept.',
  keywords: [
    'merge image into pdf',
    'add picture to pdf',
    'add jpg to pdf',
    'insert image into pdf',
    'attach photo to pdf',
    'png and pdf together',
    'scan and pdf in one file',
    'mixed files to pdf',
  ],
  related: [
    'pdf/merge-pdf',
    'pdf/images-to-pdf',
    'pdf/jpg-to-pdf',
    'pdf/png-to-pdf',
    'pdf/pdf-page-organizer',
    'pdf/compress-pdf',
  ],
  flags: { heavy: true, needsWorker: true },
  howItWorks: [
    'Each file is recognised from its first bytes, not its name: PDF, JPEG, PNG or WebP. Nothing is uploaded; everything happens in this browser tab.',
    'JPEG files are embedded byte for byte, their EXIF orientation applied as they are drawn. PNG pixels are kept at 8 bits per channel, without a colour profile; transparent areas show the white page. WebP files are decoded by your browser and stored as JPEG at quality 92, transparency turned white.',
    'Image pages take the size of the nearest PDF page before them, or of the first one after them, or A4 when there is no PDF; turned to landscape for a landscape image unless you switch that off. A margin in millimetres is optional.',
    'The PDF pages are copied without re-encoding and the file is written by pdf-lib in a background worker, with progress and a Cancel button.',
  ],
  faq: [
    {
      q: 'What size are the pages made for images?',
      a: 'By default, the same size as the PDF page just before the image in your list; an image at the start takes the size of the first PDF page after it, and with no PDF at all it gets A4. You can choose A4, US Letter or a page exactly the image’s size (at 96 pixels per inch) instead. The image is scaled to fit inside the page, small ones included, with its proportions kept and centred.',
    },
    {
      q: 'Do my PDFs or photos lose quality?',
      a: 'PDF pages are copied, not redrawn, so text, vector drawings and images inside them are unchanged. JPEG files go in exactly as they are. PNG pixels are kept without loss at 8 bits per channel, so only a 16-bit PNG loses depth. Only WebP is re-encoded, as JPEG at quality 92, because a PDF cannot hold WebP.',
    },
    {
      q: 'What happens with a damaged, protected or signed file?',
      a: 'The run stops and names the file: a PDF that is password protected or encrypted, a damaged PDF, or an image this browser cannot decode. Remove it from the list and combine again. A digital signature does not survive: the pages are copied into a new file, which carries no signature. Form fields, bookmarks and links to pages of other files are not carried over either.',
    },
    {
      q: 'How many files can I combine?',
      a: 'Up to 100 files, each up to 200 MB and 500 MB together, giving a PDF of up to 5,000 pages. Each image may have up to 40 million pixels. A warning appears for files over 100 MB, which take a while on a phone.',
    },
    {
      q: 'Can I put the files in a different order?',
      a: 'Yes. Every file in the list has move up and move down buttons, which work with a mouse, a finger or the keyboard, and a remove button. The PDF is made in the order the list shows.',
    },
  ],
  accepts: {
    kinds: ['application/pdf', 'image/jpeg', 'image/png', 'image/webp'],
    maxFiles: 100,
    action: 'Combine into one PDF',
    intent: 'organize',
    relevance: 55,
    mixedKinds: true,
    prefersMany: true,
    demoteWhen: ['encrypted'],
  },
  produces: { kinds: ['application/pdf'] },
  limits: {
    maxInputBytes: 200 * 1024 * 1024,
    maxFiles: 100,
    maxTotalBytes: 500 * 1024 * 1024,
    warnBytes: 100 * 1024 * 1024,
  },
});
