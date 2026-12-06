import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'pdf-date-stamp',
  category: 'pdf',
  title: 'PDF Date Stamp',
  description:
    'Print today’s date, or a date you choose, on every page of a PDF in the format and corner you pick, with optional words such as Received.',
  intro:
    'Mark invoices, letters or scans with the day they arrived, were approved or were filed. Choose today or type another date, pick one of seven formats from 2026-03-31 to 31 March 2026, and add words in front such as “Received:” or “Approved”. Place it in any corner, along an edge or in the middle, in the size and color you want, on every page, the first page only or the pages you list.\n\nToday means today on your device’s own clock and calendar. The stamp is written as real, selectable text; words in front that use other scripts, such as Greek, Cyrillic or Chinese, are drawn as an image instead. A stamp too long for a small page is shrunk to fit inside the margins.',
  keywords: [
    'received stamp',
    'add date to pdf',
    'dated',
    'approved stamp',
    'filing date',
    'timestamp pages',
    'today’s date',
    'invoice stamp',
  ],
  related: [
    'pdf/pdf-header-footer',
    'pdf/watermark-pdf',
    'pdf/add-pdf-page-numbers',
    'pdf/pdf-bates-numbering',
    'pdf/merge-pdf',
    'pdf/sign-pdf',
  ],
  flags: { heavy: true },
  howItWorks: [
    'Each PDF is opened in your browser; nothing is uploaded.',
    'The date is written out in the format you chose, with your words in front, and drawn at the chosen spot of each chosen page, measured from the page as it is displayed.',
    'If the line would not fit between the margins of a page it is made smaller for that page; it is never made larger.',
    'The rest of the file is saved as it was. Several files come back together as a zip.',
  ],
  faq: [
    {
      q: 'Is this a trusted timestamp or a digital signature?',
      a: 'No. It prints a date on the page as text, which anyone could also do by hand. It proves nothing about when the file was made or changed. For that you need a signature from a timestamping authority.',
    },
    {
      q: 'Which date does Today use?',
      a: 'The date on your device’s clock, in its own time zone, at the moment you press Stamp date. To print a different day, choose Another date and type it as year-month-day.',
    },
    {
      q: 'Can I stamp only the first page?',
      a: 'Yes. Choose First page under Pages, or a typed list such as 1, 5 for particular pages.',
    },
    {
      q: 'How large a file can it handle?',
      a: 'Each PDF can be up to 300 MB and you can add up to 50 at once, all stamped with the same settings. Password-protected PDFs are refused with a message; remove the password first.',
    },
  ],
  accepts: {
    kinds: ['application/pdf'],
    action: 'Stamp a date',
    intent: 'edit',
    relevance: 20,
    demoteWhen: ['encrypted'],
  },
  produces: { kinds: ['application/pdf'] },
  limits: { maxInputBytes: 300 * 1024 * 1024, warnBytes: 80 * 1024 * 1024, maxFiles: 50 },
});
