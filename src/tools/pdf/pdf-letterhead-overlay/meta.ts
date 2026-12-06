import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'pdf-letterhead-overlay',
  category: 'pdf',
  title: 'PDF Letterhead Overlay and Underlay',
  description:
    'Put the first page of a letterhead or template PDF behind or in front of every page of another document, sized to fit each page.',
  intro:
    'Written a letter or an invoice on plain pages? Add your company letterhead afterwards. Drop the document first and the letterhead PDF second, and the first page of the letterhead is placed on the pages you choose: every page, only the first, or all the others for continuation sheets.\n\nThe letterhead stays sharp because it is copied in as a drawing, not a picture, and it is stored only once however many pages use it. Put it behind the text for a normal letterhead or in front for a stamp or a frame. Both files stay on your device.',
  keywords: [
    'add letterhead to pdf',
    'pdf background',
    'pdf template',
    'stationery',
    'overlay pdf on pdf',
    'underlay',
    'company header',
    'combine two pdfs on one page',
    'pdf stamp page',
  ],
  related: [
    'pdf/watermark-pdf',
    'pdf/pdf-header-footer',
    'pdf/merge-pdf',
    'pdf/add-pdf-margins',
    'pdf/resize-pdf-pages',
  ],
  flags: { needsWorker: true },
  howItWorks: [
    'Both files are opened with pdf-lib in a background worker. Encrypted files are refused.',
    'The first page of the letterhead file is embedded once as a reusable drawing, cut to its visible area.',
    'On each chosen page it is drawn before the page’s own content (behind) or after it (in front), turned to match the page’s rotation so both read upright.',
    'Fit scales it to fit the page and centres it, Stretch fills the page exactly, and Actual size pins its top-left corner to the page’s.',
  ],
  faq: [
    {
      q: 'Which file is the letterhead?',
      a: 'The second one. The first PDF in the list is the document; the first page of the second PDF is used as the letterhead. Use the arrows beside each file to swap them.',
    },
    {
      q: 'Why can I not see the letterhead behind my pages?',
      a: 'Some pages are painted with a solid white background, and every scanned page is a picture covering the whole sheet. Either hides anything behind it. Choose In front instead.',
    },
    {
      q: 'Can I use a different letterhead for following pages?',
      a: 'Run the tool twice: once with your first-page letterhead on the first page only, then on the result with your continuation letterhead on all but the first.',
    },
    {
      q: 'Are links in the letterhead kept?',
      a: 'No. Its text and drawings are copied, but links, form fields and comments on the letterhead page are not. The document’s own links and fields are kept.',
    },
  ],
  accepts: {
    kinds: ['application/pdf'],
    minFiles: 2,
    maxFiles: 2,
    action: 'Apply letterhead',
    intent: 'edit',
    relevance: 25,
    demoteWhen: ['encrypted'],
  },
  produces: { kinds: ['application/pdf'] },
  limits: { maxInputBytes: 200 * 1024 * 1024, maxTotalBytes: 300 * 1024 * 1024 },
});
