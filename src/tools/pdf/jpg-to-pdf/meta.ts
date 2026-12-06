import { defineTool } from '@/lib/tool';

/*
 * A preset: this route renders pdf/images-to-pdf with the values below as its
 * starting point. It has no code of its own. A4 and fitting the whole image
 * are the host's defaults, so only the narrower margin is set.
 */
export default defineTool({
  slug: 'jpg-to-pdf',
  category: 'pdf',
  title: 'JPG to PDF Converter',
  description:
    'Turn JPG photos and scans into a single PDF on A4 pages, one picture per page, upright and in the order you set.',
  intro:
    'Phone photos of receipts, a stack of scanned forms, pictures for a report: add the JPG files, put them in order with the arrows, and save one PDF with a page for each. Pages start as A4 with a 5 mm border, each turned portrait or landscape to suit its picture, and you can switch to Letter, A3, A5, Legal or pages cut to each photo.\n\nThe JPG data is placed in the PDF exactly as it is, never compressed again, so there is no extra blur or blockiness, and a sideways phone photo is shown the right way up from its rotation tag. Everything happens in this browser tab.',
  keywords: [
    'jpeg to pdf',
    'photos to pdf',
    'scans to one pdf',
    'receipts to pdf',
    'combine jpgs',
    'camera pictures',
    'phone photos pdf',
    'jfif to pdf',
  ],
  related: [
    'pdf/images-to-pdf',
    'pdf/compress-pdf',
    'pdf/merge-pdf',
    'pdf/pdf-to-jpg',
    'image/image-compressor',
    'image/strip-image-metadata',
  ],
  faq: [
    {
      q: 'Will the PDF be as big as my photos?',
      a: 'Close to it. Each JPG goes in unchanged, so the PDF is about the size of all the photos added together plus a few kilobytes. Ten 4 MB phone photos make a PDF of about 40 MB. To send a smaller file, shrink the photos first with an image compressor, or compress the finished PDF.',
    },
    {
      q: 'Why are some photos on landscape pages?',
      a: 'Orientation starts on Match the image, so a wide photo gets a landscape page and a tall one a portrait page, and neither is shrunk to fit sideways. Choose Portrait or Landscape to put every page the same way round.',
    },
    {
      q: 'Does the location from my phone photos end up in the PDF?',
      a: 'It can. Because each JPG is embedded byte for byte, its EXIF data, including the date, the camera and any GPS position, travels inside the PDF with it. Remove that metadata from the photos first if the PDF is going to other people.',
    },
    {
      q: 'Can a scanned A4 page fill the whole sheet?',
      a: 'Set Margins to 0 and a scan with the proportions of A4 fills the page edge to edge. Placement set to Fill, trimming edges covers the page whatever the scan’s shape, cutting off what overhangs.',
    },
    {
      q: 'How many photos can go in one PDF?',
      a: 'Up to 200 files of up to 100 MB each, 1 GB in total. Every photo is held in memory while the PDF is written, so on a phone it is wiser to make several smaller PDFs and merge them.',
    },
  ],
  accepts: {
    kinds: ['image/jpeg'],
    minFiles: 1,
    action: 'Convert to PDF',
    intent: 'convert',
    relevance: 70,
    bestFor: ['image/jpeg'],
    prefersMany: true,
  },
  produces: { kinds: ['application/pdf'] },
  preset: { of: 'pdf/images-to-pdf', values: { margin: 5 } },
});
