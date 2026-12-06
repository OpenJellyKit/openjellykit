import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'compress-pdf',
  category: 'pdf',
  title: 'Compress PDF',
  description:
    'Make a PDF smaller by re-encoding oversized photos and tidying its structure, with the size before and after measured.',
  intro:
    'Most oversized PDFs carry photos stored with far more pixels than the page shows. This tool finds each photo, works out the size it is printed at, and re-encodes it as a JPEG at the resolution you choose. It also drops data nothing uses and packs the rest into compressed object streams. Text, fonts and vector drawings are never re-encoded, so they stay sharp.\n\nThe result is checked before you download it: it must reopen with the same number of pages, and it must be smaller. If it is not, you keep your original and are told why. Everything runs in your browser; the file is never uploaded.',
  keywords: [
    'reduce pdf size',
    'shrink pdf',
    'make pdf smaller',
    'pdf optimizer',
    'optimize pdf',
    'pdf for email',
    'downsample images',
    'lower resolution',
    'file size',
    'smaller file',
  ],
  related: [
    'pdf/merge-pdf',
    'pdf/split-pdf',
    'pdf/extract-pdf-pages',
    'pdf/pdf-to-images',
    'pdf/unlock-pdf',
    'image/image-compressor',
  ],
  flags: { heavy: true, needsWorker: true },
  howItWorks: [
    'The PDF is opened by pdf-lib in a background worker. Objects that nothing refers to are dropped, and everything else is written back in compressed object streams.',
    'Each image the pages draw is measured from the page content: an image printed 4 inches wide needs 600 pixels across at 150 DPI, however many it was stored with.',
    'Plain RGB and gray photos, stored as JPEG or Flate, are decoded by the browser, reduced by area averaging when they hold more detail than needed, and re-encoded as JPEG. CMYK, line art, masks and other kinds are left exactly as they are.',
    'An image is replaced only when its new version is smaller. The whole file is then reopened and its pages counted, and it is offered only if it is smaller than the original.',
  ],
  faq: [
    {
      q: 'Will text stay sharp?',
      a: 'Yes. Text, fonts and vector drawings are never re-encoded; only photos are. The one exception is Flatten pages, a last resort you choose yourself, which turns every page into a picture and says so plainly.',
    },
    {
      q: 'Why did my PDF hardly shrink, or not at all?',
      a: 'It was probably already compact: mostly text, or photos already stored near the resolution they are printed at. Scans stored as JBIG2, fax or JPEG 2000 images, and CMYK print images, are left untouched. The report lists every image that was left alone, and why.',
    },
    {
      q: 'Which compression level should I choose?',
      a: 'Balanced (150 DPI) suits most documents, on screen and printed at the office. Light (200 DPI) is for print where photos matter. Strong (100 DPI) is for email and screen reading. Lossless changes no pixels and saves the least.',
    },
    {
      q: 'Does it work on password-protected or signed PDFs?',
      a: 'An encrypted PDF is refused: remove its password or restrictions first. A digitally signed PDF can be compressed, but any rewrite invalidates its signature, and the report warns you when a file declares one.',
    },
    {
      q: 'How large a PDF can it handle?',
      a: 'Files up to 250 MB. Large files take a while and need memory, as everything happens on your device. Images with more pixels than 4096 × 4096 (about 16.8 million) are left as they are, because iPhones cannot decode anything larger in a browser.',
    },
  ],
  accepts: {
    kinds: ['application/pdf'],
    maxFiles: 1,
    action: 'Compress',
    intent: 'compress',
    relevance: 90,
    bestFor: ['application/pdf'],
    boostWhen: ['large'],
    demoteWhen: ['encrypted'],
  },
  produces: { kinds: ['application/pdf'] },
  limits: { maxInputBytes: 250 * 1024 * 1024, warnBytes: 60 * 1024 * 1024 },
});
