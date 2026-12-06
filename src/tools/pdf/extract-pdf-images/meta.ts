import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'extract-pdf-images',
  category: 'pdf',
  title: 'Extract Images from PDF',
  description:
    'Save the photos and pictures embedded in a PDF as separate PNG or JPG files, each named with its page and pixel size.',
  intro:
    'Get the pictures back out of a PDF: product photos from a catalogue, figures from a paper, scans from a report. Every image the pages draw is decoded at its own stored resolution and saved as a PNG, or as a JPG if you prefer smaller files, with its page number and its width and height in pixels in the file name. Several images download together as a zip.\n\nThe PDF is decoded on your device by the same engine Firefox uses, including JPEG 2000 and fax-style black-and-white images, and is never uploaded.',
  keywords: [
    'pdf image extractor',
    'get pictures from pdf',
    'save photos from pdf',
    'pdf to png',
    'pdf to jpg',
    'export images',
    'pdfimages',
    'rip images',
    'pull images out of pdf',
  ],
  related: [
    'pdf/pdf-to-images',
    'pdf/pdf-color-space-inspector',
    'pdf/split-pdf',
    'image/image-compressor',
    'image/image-resizer',
  ],
  flags: { heavy: true, needsWorker: true },
  howItWorks: [
    'pdf.js reads each page’s drawing instructions in a background worker and decodes every image they paint, with its transparency mask applied, at the image’s own pixel size rather than the size it appears on the page.',
    'Each image is drawn onto a canvas and saved as PNG (lossless) or JPG. JPG has no transparency, so transparent areas become white.',
    'An image that appears on several pages, or under several names, is saved once. Stencil masks, which are shapes painted in a single color rather than pictures, are not saved.',
  ],
  faq: [
    {
      q: 'Are the images exactly as they are stored in the PDF?',
      a: 'The pixels are the stored ones, at full resolution, but they are re-encoded: a JPEG inside the PDF comes out as a PNG (lossless, larger) or as a fresh JPG. Colors are converted to RGB the way a PDF viewer shows them, so CMYK images become RGB.',
    },
    {
      q: 'Why are some pictures missing?',
      a: 'Logos and charts are often drawn as vector shapes, not images, and scanned text may be stored as a stencil mask. Neither is a stored picture. Use PDF to Images to save whole pages instead.',
    },
    {
      q: 'What is the file ending in “-not-saved.txt”?',
      a: 'It appears only when some images could not be saved, for example one larger than 100 million pixels, which no browser can draw, and lists each one by page and size.',
    },
    {
      q: 'Is there a limit?',
      a: 'PDFs up to 1 GB are accepted, with a warning above 150 MB, and up to 5,000 images are saved from one file. Encrypted PDFs need their password removed first.',
    },
  ],
  accepts: {
    kinds: ['application/pdf'],
    action: 'Extract images',
    intent: 'extract',
    relevance: 50,
    demoteWhen: ['encrypted'],
  },
  produces: { kinds: ['image/png', 'image/jpeg', 'text/plain'] },
  limits: { maxInputBytes: 1024 * 1024 * 1024, warnBytes: 150 * 1024 * 1024 },
});
