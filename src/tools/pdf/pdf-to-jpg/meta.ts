import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'pdf-to-jpg',
  category: 'pdf',
  title: 'PDF to JPG',
  description:
    'Save each page of a PDF as a JPG picture, with a quality slider and a choice of 72, 144 or 300 DPI; several pages download as a zip.',
  intro:
    'JPG is the format every phone, email client, chat app and photo viewer opens without a second thought, which makes it the easy way to share a page of a PDF with someone who will only glance at it. Each page becomes one numbered JPG; a document with several pages downloads as a zip.\n\nThe quality slider trades file size against sharpness: around 85 suits most pages, lower values shrink scans and photos further. Rendering happens on your device with pdf.js, so the document never leaves it.',
  keywords: [
    'pdf to jpeg',
    'pdf page to picture',
    'save pdf as jpg',
    'pdf to photo',
    'export pdf page',
    'jpg quality',
    'pdf snapshot',
  ],
  faq: [
    {
      q: 'What quality setting should I use?',
      a: 'Start at 85 to 90. Text stays readable and files stay small. Drop to 60 or 70 for scanned pages and photographs where tiny artefacts do not matter, or raise it to 95 when the pictures will be edited again.',
    },
    {
      q: 'Why does text look slightly soft in the JPG?',
      a: 'JPG compression smooths sharp edges, and text is made of sharp edges. If you need crisp lettering, choose PNG in the format switch above the button, or raise the resolution to 300 DPI.',
    },
    {
      q: 'What happens to transparent areas?',
      a: 'JPG has no transparency. Pages are drawn on white paper first, which is how a PDF reader shows them anyway.',
    },
    {
      q: 'Can it convert a password-protected PDF?',
      a: 'No. The PDF must open without a password. Remove the password first with a tool you trust, then convert the unlocked copy.',
    },
  ],
  accepts: {
    kinds: ['application/pdf'],
    action: 'Convert to JPG',
    intent: 'convert',
    relevance: 75,
    demoteWhen: ['encrypted'],
  },
  produces: { kinds: ['image/jpeg'] },
  preset: { of: 'pdf/pdf-to-images', values: { format: 'jpeg' } },
});
