import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'delete-pdf-pages',
  category: 'pdf',
  title: 'Delete PDF Pages',
  description:
    'See every page of a PDF as a thumbnail, tap the ones you do not want, and download a new PDF with the rest.',
  intro:
    'A scan with a blank side in the middle, a contract with a cover sheet nobody needs, a slide deck with the appendix still attached: open the PDF, look at the pages, and tap the ones to drop. Each marked page stays where it was, struck through, so a slip is one more tap to put right, and every step can be undone.\n\nFor long documents you can also type the pages, such as "3, 8-12" or "even". The pages you keep are copied as they are, without re-encoding, so text stays selectable and images keep their quality.',
  keywords: [
    'remove pages',
    'pdf page remover',
    'cut pages out',
    'drop blank pages',
    'page thumbnails',
    'erase a page',
    'trim pdf',
    'take out pages',
  ],
  related: [
    'pdf/pdf-page-organizer',
    'pdf/remove-pdf-page-ranges',
    'pdf/reorder-pdf-pages',
    'pdf/extract-pdf-pages',
    'pdf/split-pdf',
    'pdf/rotate-pdf',
  ],
  flags: { heavy: true, needsWorker: true },
  howItWorks: [
    'The PDF is opened in your browser and its pages are drawn as thumbnails as you scroll to them. Nothing is uploaded.',
    'Tap, click or press Space on a page to mark it for deletion, and again to bring it back. A typed list such as "2, 5-7" or "odd" marks pages by number, counted as they are in the file.',
    'Make PDF copies the unmarked pages, in their original order, into a new file in the background. Your original file is never changed.',
  ],
  faq: [
    {
      q: 'What if I mark the wrong page?',
      a: 'Tap it again. Marked pages stay in the grid, struck through, until you hide them, and Undo (Ctrl or Command with Z) steps back through everything you did. Nothing is final until you make the new PDF, and even then your original file is untouched.',
    },
    {
      q: 'Do the pages I keep change in any way?',
      a: 'No. They are copied without re-encoding, with their size, rotation, text and images as they were. Links between pages you keep still work; links to a deleted page are dropped. The outline (bookmarks) is not carried over.',
    },
    {
      q: 'Can I use it without a mouse?',
      a: 'Yes. Tab into the grid, move with the arrow keys and press Space to mark or restore the page in focus. Screen readers hear each page by number and whether it will be deleted.',
    },
    {
      q: 'Does it work with password-protected PDFs?',
      a: 'You can enter the password to look through the pages, but a protected file cannot be saved from: this tool does not remove protection. Unlock the PDF first, then open it here.',
    },
    {
      q: 'How large a PDF can it take?',
      a: 'Files up to 200 MB and 5,000 pages. Thumbnails are drawn only for the pages near the screen, so a document of a thousand pages opens at once; a warning appears above 80 MB because writing the new file takes a while on a phone.',
    },
  ],
  accepts: {
    kinds: ['application/pdf'],
    maxFiles: 1,
    action: 'Delete pages',
    intent: 'organize',
    relevance: 62,
    boostWhen: ['manyPages'],
    demoteWhen: ['encrypted'],
  },
  produces: { kinds: ['application/pdf'] },
  limits: { maxInputBytes: 200 * 1024 * 1024, warnBytes: 80 * 1024 * 1024 },
});
