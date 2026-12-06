import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'pdf-page-dimensions',
  category: 'pdf',
  title: 'PDF Page Dimensions',
  description:
    'List every page’s size in points, millimetres and inches, its paper name, rotation, and its media, crop, bleed and trim boxes.',
  intro:
    'Before a PDF goes to a printer, into an imposition tool or onto a slide, it helps to know exactly what size each page is, and whether a stray landscape page or a US Letter sheet has crept into an A4 document. This tool reads every page and lists its size in points, millimetres and inches, names the standard sheet it matches (A4, Letter, B5, a 16:9 slide…), and shows its orientation and rotation.\n\nFor print work it also lists the boxes a PDF can carry: the media box (the sheet), the crop box (what a reader shows), and the bleed and trim boxes a printer uses. Nothing is rendered and nothing is uploaded.',
  keywords: [
    'pdf page size',
    'pdf paper size',
    'check pdf is a4',
    'pdf trim box',
    'pdf bleed box',
    'pdf crop box',
    'media box',
    'pdf page orientation',
    'pdf points to mm',
  ],
  related: ['pdf/pdf-page-counter', 'pdf/rotate-pdf', 'pdf/split-pdf', 'pdf/pdf-to-images'],
  flags: { needsWorker: true },
  howItWorks: [
    'pdf-lib reads the file’s page tree in a background worker, including values a page inherits from its parents. Page sizes are not encrypted, so encrypted files can usually be read too.',
    'The displayed size is the crop box, clipped to the media box and turned by the page’s rotation, with any user unit applied. A point is 1/72 inch: 72 points make 25.4 mm.',
    'The size is compared with ISO A, B and C sizes, US and ANSI sizes, JIS B sizes, DL envelopes and 16:9 and 4:3 slides. Within 2 mm on both sides it gets that name; within 25 mm the nearest name is given with the difference.',
  ],
  faq: [
    {
      q: 'Why does my A4 page show as 595.28 × 841.89?',
      a: 'PDF measures in points of 1/72 inch. A4 is 210 × 297 mm, which is 595.28 × 841.89 points. The millimetre column converts it back.',
    },
    {
      q: 'What do the media, crop, bleed and trim boxes mean?',
      a: 'The media box is the whole sheet. The crop box is what a reader shows. The trim box is the finished size after cutting, and the bleed box the area printed beyond it. Boxes a page does not set show as “Not set”; they then default to the crop box.',
    },
    {
      q: 'Why are width and height swapped for some pages?',
      a: 'A page can be stored upright and carry a rotation. The pages table shows the size as a reader displays it, after rotation. The boxes table shows the boxes as stored.',
    },
    {
      q: 'How many pages can it list?',
      a: 'The summary covers every page. The tables list the first 1,000. Files up to 300 MB are accepted.',
    },
  ],
  accepts: {
    kinds: ['application/pdf'],
    maxFiles: 1,
    action: 'Page sizes',
    intent: 'inspect',
    relevance: 20,
  },
  limits: { maxInputBytes: 300 * 1024 * 1024, warnBytes: 100 * 1024 * 1024 },
});
