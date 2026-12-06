import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'tiff-to-png',
  category: 'image',
  title: 'TIFF to PNG Converter',
  description:
    'Convert TIFF images to PNG or JPEG in your browser, with each page of a multi-page TIFF saved as an image of its own.',
  intro:
    'TIFF is the format of scanners, fax software and print work, and most browsers and phones cannot show it. This page decodes TIFF files itself and saves each page as a PNG (lossless, keeps transparency) or a JPEG (smaller, for photos). A ten-page scan becomes ten images, collected in one zip.\n\nBefore you convert, each file shows its page count, and any page this tool cannot decode is named with the reason: a compression it does not know, floating-point data, or a page too large for the browser. The other pages still convert.',
  keywords: [
    'tif to png',
    'tiff to jpg',
    'multi-page tiff',
    'scanned document',
    'fax tiff',
    'lzw tiff',
    'cmyk tiff',
    'split tiff pages',
    'open tiff',
  ],
  related: [
    'image/image-converter',
    'image/png-to-jpg',
    'image/image-compressor',
    'image/image-metadata-viewer',
  ],
  flags: { needsWorker: true },
  howItWorks: [
    'Reads the list of pages from the TIFF and checks each one before decoding anything, so a page it cannot read is named before you start.',
    'Decodes uncompressed, LZW, Deflate (ZIP), PackBits, JPEG and CCITT Group 3 and 4 fax pages, in strips or tiles, in the background.',
    'Turns greyscale, RGB, palette and CMYK pixels at 1 to 16 bits per sample into 8-bit colour, keeping transparency.',
    'Saves each page as a PNG, or as a JPEG on a white background at the quality you choose. Nothing leaves your device.',
  ],
  faq: [
    {
      q: 'What happens to a multi-page TIFF?',
      a: 'Every page becomes its own image, named like scan-page-1.png (scan-page-01.png when there are ten pages or more), and Download all puts them in one zip. Small preview copies that some programs store inside the file are left out, and the file says so.',
    },
    {
      q: 'Which TIFF files can it not read?',
      a: 'Pages compressed with JPEG 2000, JBIG, LZMA, Zstandard, WebP or old-style JPEG; floating-point or signed data; the Lab and LogLuv colour models; channels stored as separate planes; and BigTIFF files. Each such page is named with its reason before you convert, and the other pages still convert. A page whose data turns out to be damaged while converting is listed, with the reason, in a text file saved with the other pages.',
    },
    {
      q: 'Are 16-bit and CMYK colours kept exactly?',
      a: 'No. PNG and JPEG are saved with 8 bits per channel, so 16-bit pages lose their finest steps. CMYK is converted with a plain formula rather than a colour profile, so print colours can look a little different from what print software shows.',
    },
    {
      q: 'How big can a TIFF be?',
      a: 'Files up to 200 MB, with pages up to 50 megapixels (about 7,000 × 7,000 pixels). iPhones and iPads allow a canvas of about 16.7 megapixels, so a larger page is named and skipped there.',
    },
    {
      q: 'Are my files uploaded?',
      a: 'No. The TIFF is read and decoded by this page in your browser, and the images are made there too. Nothing is sent anywhere.',
    },
  ],
  accepts: {
    kinds: ['image/tiff'],
    action: 'Convert to PNG',
    intent: 'convert',
    relevance: 90,
    bestFor: ['image/tiff'],
    boostWhen: ['multiPage'],
  },
  produces: { kinds: ['image/png', 'image/jpeg'] },
  limits: { maxInputBytes: 200 * 1024 * 1024, warnBytes: 50 * 1024 * 1024 },
});
