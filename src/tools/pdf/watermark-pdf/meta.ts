import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'watermark-pdf',
  category: 'pdf',
  title: 'Watermark PDF',
  description:
    'Lay text such as DRAFT or CONFIDENTIAL across PDF pages, once or tiled, with your own angle, size, color and opacity.',
  intro:
    'Mark a document as a draft, a copy, confidential or meant for one person before you send it. Type the words, then set the angle (diagonal by default), size, color, boldness and how see-through they are. Place one watermark per page, in the middle or at an edge or corner, or tile it over the whole page so it cannot be cropped off. Apply it to every page, odd or even pages, or the pages you list.\n\nThe watermark is drawn over the page content, see-through so the page stays readable. Latin text is written as real PDF text; words in other scripts, such as Greek, Cyrillic, Chinese, Arabic or emoji, are drawn with your device’s fonts as a sharp image. A single watermark too large for a page is shrunk to fit it, so one setting suits A4, letter and small pages. This tool adds text watermarks only, not logos or pictures.',
  keywords: [
    'draft stamp',
    'confidential',
    'copy',
    'sample',
    'diagonal text',
    'stamp pdf',
    'tiled watermark',
    'protect document',
    'mark pages',
  ],
  related: [
    'pdf/pdf-header-footer',
    'pdf/pdf-date-stamp',
    'pdf/add-pdf-page-numbers',
    'pdf/pdf-bates-numbering',
    'pdf/merge-pdf',
    'pdf/rotate-pdf',
    'pdf/sign-pdf',
    'pdf/redact-pdf',
  ],
  flags: { heavy: true },
  howItWorks: [
    'Each PDF is opened in your browser; nothing is uploaded.',
    'The text is measured, turned to your angle, and placed on each chosen page as it is displayed, so it comes out the same way up on pages that are turned sideways.',
    'Tiled watermarks are repeated in offset rows across the whole page, the gap you set apart. A tile setting that would put more than 600 copies on one page is refused, with a message.',
    'The rest of the file is saved as it was. Several files come back together as a zip.',
  ],
  faq: [
    {
      q: 'Can someone remove the watermark?',
      a: 'Someone with a PDF editor can, because it is an added layer, not part of the original page. It deters casual copying and makes the status of a document clear; it is not a lock. Tiling makes it harder to crop away.',
    },
    {
      q: 'Does the watermark hide the text underneath?',
      a: 'It is drawn on top, but see-through at the opacity you choose; the default of 25 percent keeps the page readable. Text under it stays selectable and searchable.',
    },
    {
      q: 'Can I use my logo as a watermark?',
      a: 'Not with this tool: it draws text only. You can use any characters your device has fonts for, including symbols such as © or ★, which are drawn as an image when the standard PDF font lacks them.',
    },
    {
      q: 'Why is my watermark smaller than the size I set?',
      a: 'A single watermark that would not fit inside the page’s margins at that size is shrunk for that page. Choose a smaller angle or a shorter text if you want it larger.',
    },
    {
      q: 'How large a file can it handle?',
      a: 'Each PDF can be up to 300 MB and you can add up to 50 at once, all watermarked with the same settings. Password-protected PDFs are refused with a message; remove the password first.',
    },
  ],
  accepts: {
    kinds: ['application/pdf'],
    action: 'Watermark',
    intent: 'edit',
    relevance: 55,
    demoteWhen: ['encrypted'],
  },
  produces: { kinds: ['application/pdf'] },
  limits: { maxInputBytes: 300 * 1024 * 1024, warnBytes: 80 * 1024 * 1024, maxFiles: 50 },
});
