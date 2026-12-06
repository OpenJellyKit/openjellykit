import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'pdf-to-webp',
  category: 'pdf',
  title: 'PDF to WebP',
  description:
    'Export the pages of a PDF as compact WebP images for the web, with a quality setting and a choice of resolution.',
  intro:
    'WebP images are usually noticeably smaller than JPG or PNG at the same visual quality, which makes them a good fit for putting document pages on a website, in a help centre or in a lightweight preview. This tool draws each page of your PDF with pdf.js and saves it as one numbered WebP file; several pages download together as a zip.\n\nNot every browser can create WebP files. Safari, for one, can display them but not write them. This tool checks before it starts and, unless you switch it off, saves PNG files there instead, named .png so nothing is mislabelled.',
  keywords: [
    'pdf to webp converter',
    'pdf pages for website',
    'webp export',
    'pdf to web image',
    'smaller page images',
    'pdf preview images',
    'pdf page thumbnails',
  ],
  related: ['pdf/pdf-to-png', 'pdf/pdf-to-jpg', 'pdf/pdf-to-images', 'image/image-compressor'],
  flags: { heavy: true },
  howItWorks: [
    'Before converting, the tool asks the browser to encode a one-pixel WebP image and checks that WebP, and not PNG, came back.',
    'pdf.js parses the PDF in a background worker, with its fonts and decoders served from this site, and draws each page on white at the chosen resolution: a PDF point is 1/72 inch, so 144 DPI doubles the pixel size.',
    'The browser encodes each page at your quality setting. Pages download one by one or together as a zip, numbered in page order.',
  ],
  faq: [
    {
      q: 'What happens in a browser that cannot write WebP?',
      a: 'With “Save PNG instead” on (the default), you get PNG files with a .png extension, which are lossless and larger. With it off, the tool stops and says so. Chrome, Edge and Firefox write WebP; Safari does not.',
    },
    {
      q: 'Which quality should I choose?',
      a: 'Around 80 keeps text crisp while keeping files small. Go lower for pages that are mostly photographs, higher if you will edit the images again. Quality 100 gives the largest, sharpest files.',
    },
    {
      q: 'Why is a page refused at 300 DPI?',
      a: 'Each image is held to about 16.7 million pixels, because iPhones and iPads draw larger images blank, and WebP cannot store a side over 16,383 pixels. An A3 page at 300 DPI is just over that. Choose 144 DPI for large pages.',
    },
    {
      q: 'Can it open a password-protected PDF?',
      a: 'No. The PDF must open without a password. Remove the password first, then convert the unlocked copy.',
    },
  ],
  accepts: {
    kinds: ['application/pdf'],
    action: 'Convert to WebP',
    intent: 'convert',
    relevance: 25,
    demoteWhen: ['encrypted'],
  },
  produces: { kinds: ['image/webp', 'image/png'] },
  limits: { maxInputBytes: 1024 * 1024 * 1024, warnBytes: 150 * 1024 * 1024 },
});
