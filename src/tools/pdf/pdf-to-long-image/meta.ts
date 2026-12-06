import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'pdf-to-long-image',
  category: 'pdf',
  title: 'PDF to Long Image Converter',
  description:
    'Stitch every page of a PDF into one tall PNG or JPEG to scroll on a phone or post in a chat, split into numbered parts only where a browser must.',
  intro:
    'A PDF is awkward to read in a chat or on a small screen. This tool draws its pages one under another at the width you choose (1080 pixels suits most phones), with an optional gap and background colour between them, and saves the result as one tall PNG or JPEG you can scroll with a thumb.\n\nBrowsers limit how large a single picture can be, and Safari on iPhone allows the least. The tool measures that limit in your browser before drawing anything. When the whole document does not fit, it splits between pages, never through one, into numbered pictures delivered in one zip, and tells you how many and why. Nothing is uploaded.',
  keywords: [
    'pdf to one image',
    'stitch pdf pages',
    'pdf to scrolling image',
    'pdf to tall jpg',
    'pdf to long png',
    'combine pdf pages into one picture',
    'pdf for chat',
    'pdf for phone',
    'vertical image',
    'page stitcher',
  ],
  related: [
    'pdf/pdf-to-images',
    'pdf/pdf-to-pptx',
    'pdf/extract-pdf-pages',
    'pdf/compress-pdf',
    'image/image-compressor',
  ],
  flags: { heavy: true, needsWorker: true },
  howItWorks: [
    'pdf.js reads the PDF in a background worker, using fonts and decoders served from this site. The tool first reads only each page’s size and rotation.',
    'Every page is scaled to the chosen width. The tool then works out, before drawing, how tall one picture can be here: at most 16,384 pixels a side and the canvas area this browser really supports, which it tests once (about 16.7 megapixels on iPhone).',
    'Pages fill a picture in reading order, and a new picture begins only when the next page would not fit. A single page taller than the limit is scaled down until it fits, centred, and the result says so.',
    'Each page is drawn on a canvas of its own, copied in and released before the next. The finished picture is checked for pixels at its far corner before it is saved, so a browser that silently refuses a large canvas produces an error, not a blank file.',
  ],
  faq: [
    {
      q: 'Why did I get several pictures instead of one?',
      a: 'One picture could not hold the whole document in your browser. A picture can be at most 16,384 pixels tall, less on iPhone at wide widths, so at 1080 pixels wide ten or eleven Letter or A4 pages fit in one. The tool splits between pages into numbered parts in a zip and says why. A smaller width fits more pages into each picture.',
    },
    {
      q: 'What happens to a page that is taller than the limit on its own?',
      a: 'It is scaled down, proportions kept, until it is exactly as tall as one picture can be, and centred on the background colour. The result lists every page this happened to. Nothing is ever cut off.',
    },
    {
      q: 'PNG or JPEG?',
      a: 'JPEG gives much smaller files, which chat apps and slow connections prefer. PNG keeps the edges of small text perfectly crisp but can be several times larger.',
    },
    {
      q: 'How large a PDF can it handle?',
      a: 'Files up to 500 MB and up to 1,000 pages at once; use the Pages box to choose a range. Pages are drawn one at a time, so memory stays modest even for long documents. The pictures together may come to at most 512 MB.',
    },
    {
      q: 'Is my PDF uploaded?',
      a: 'No. Everything happens in your browser. The PDF engine is downloaded from this site the first time you use it and also works offline after that. Password-protected PDFs are refused with a message; remove the password first.',
    },
  ],
  accepts: {
    kinds: ['application/pdf'],
    maxFiles: 1,
    action: 'Make one long image',
    intent: 'convert',
    relevance: 35,
    demoteWhen: ['encrypted'],
  },
  produces: { kinds: ['image/jpeg', 'image/png', 'application/zip'] },
  limits: { maxInputBytes: 500 * 1024 * 1024, warnBytes: 100 * 1024 * 1024 },
});
