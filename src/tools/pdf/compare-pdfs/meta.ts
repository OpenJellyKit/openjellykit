import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'compare-pdfs',
  category: 'pdf',
  title: 'Compare PDFs',
  description:
    'Compare two PDFs page by page: a pixel difference map, side-by-side and split views, and a line-by-line text diff. Nothing is uploaded.',
  intro:
    'Find out what changed between two versions of a contract, a report, an invoice or a design proof. Add the original and the revised PDF and every page is compared twice: by its pixels, so a moved logo or a swapped figure shows up, and by its text, so a reworded clause is marked down to the character.\n\nThe visual diff has three views: changed pixels highlighted in magenta over a faint copy of the page, the two pages side by side, and a divider you drag across to reveal one over the other. The text diff shows one page or the whole document, inline or side by side, and can ignore case and spacing. A summary counts the pages that differ and takes you from one changed page to the next, and you can save a page’s difference map as a PNG or the text differences as a report.',
  keywords: [
    'pdf diff',
    'diff two pdfs',
    'pdf comparison',
    'difference between two pdfs',
    'compare documents',
    'document comparison',
    'side by side pdf',
    'what changed in a pdf',
    'compare contract versions',
    'redline',
    'visual diff',
    'pdf text diff',
    'compare two files',
  ],
  related: [
    'text/text-diff',
    'image/image-compare',
    'code/diff-checker',
    'pdf/pdf-to-text',
    'pdf/ocr-pdf',
    'files/file-compare',
  ],
  flags: { heavy: true, needsWorker: true },
  howItWorks: [
    'pdf.js, loaded from this site on first use, opens both files on your device. Page 1 is compared with page 1, page 2 with page 2 and so on; a page only one PDF has is marked as extra.',
    'Each pair of pages is drawn at 144 DPI on white and compared pixel by pixel in a background worker. Pages of different sizes are laid on one sheet from their top left corners, at the same scale, and the size difference is stated.',
    'A sensitivity setting decides how large a difference counts. Normal ignores the faint edge noise two exports of the same page can have; Exact counts every pixel that is not identical. Changing it does not draw the pages again.',
    'The text of each page is rebuilt into lines from where its words sit, then compared line by line, with the characters that differ marked inside a changed line. For all pages the two texts are compared as one document, so a paragraph pushed onto the next page still lines up.',
  ],
  faq: [
    {
      q: 'Why is a page marked as different when it looks the same?',
      a: 'Two exports of one document can differ by a few brightness levels along the edges of letters, and Exact counts those. Normal ignores them. A page can also be the same to the eye and differ in its text layer, for example after a font was replaced, or differ only in page size; the summary says which of these it found.',
    },
    {
      q: 'What happens if a page was added or removed?',
      a: 'Pages are compared by number, so after an inserted page every later page is held against the wrong one and will show as changed. The text diff for all pages does not have this problem: it compares the two texts as one document, so only the inserted text is marked.',
    },
    {
      q: 'Can it compare scanned PDFs?',
      a: 'The visual diff works on any PDF, scans included, although two scans of the same paper never match pixel for pixel: use Relaxed, and expect noise. The text diff needs a text layer, which scans do not have. Make them searchable with OCR first to compare their words.',
    },
    {
      q: 'Does it work with password-protected PDFs?',
      a: 'Yes. A PDF that needs a password to open asks for it on the page. The password is used on your device to open the file for comparing and is not stored.',
    },
    {
      q: 'How large can the PDFs be?',
      a: 'Each file can be up to 200 MB. Time grows with the number of pages: on a laptop, pages of text go through at several a second, pages full of photos or drawings more slowly. Results appear as they are ready, and you can stop at any point and keep what was compared. Very large pages, such as posters, are drawn below 144 DPI to fit in memory.',
    },
    {
      q: 'Are my documents uploaded anywhere?',
      a: 'No. Both PDFs are opened, drawn and compared in your browser, and the report and the difference images are made there too. Nothing is sent to a server, and nothing is kept after you close the page.',
    },
  ],
  accepts: {
    kinds: ['application/pdf'],
    minFiles: 2,
    maxFiles: 2,
    action: 'Compare',
    intent: 'inspect',
    relevance: 45,
    demoteWhen: ['undecodable'],
  },
  produces: { kinds: ['image/png', 'text/markdown', 'text/plain'] },
  limits: { maxInputBytes: 200 * 1024 * 1024, maxFiles: 2, warnBytes: 50 * 1024 * 1024 },
});
