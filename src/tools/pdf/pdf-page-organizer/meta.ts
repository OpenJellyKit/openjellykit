import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'pdf-page-organizer',
  category: 'pdf',
  title: 'PDF Page Organizer',
  description:
    'Lay out the pages of one or more PDFs as thumbnails, then reorder, rotate, delete, copy and split them.',
  intro:
    'One desk for every page job. Open a PDF, or several, and each page is laid out as a thumbnail: drag pages into place, even from one file into the middle of another, turn the ones that came out sideways, delete what you do not need, duplicate a form page, and slip in a blank sheet where a chapter should start on a right-hand side.\n\nWhen the pages look right, download them as one PDF. Or mark where the document should be cut with "Split here" and get the parts as separate PDFs in a ZIP. Deleted pages stay visible as struck-through ghosts, and every step can be undone.',
  keywords: [
    'rearrange pages',
    'combine and reorder',
    'rotate pages',
    'delete pages',
    'duplicate page',
    'insert blank page',
    'page thumbnails',
    'split into parts',
    'sort pages',
    'pdf editor pages',
  ],
  related: [
    'pdf/reorder-pdf-pages',
    'pdf/delete-pdf-pages',
    'pdf/merge-pdf',
    'pdf/split-pdf',
    'pdf/rotate-pdf',
    'pdf/extract-pdf-pages',
    'pdf/duplicate-pdf-pages',
  ],
  flags: { heavy: true, needsWorker: true },
  howItWorks: [
    'Each PDF is opened in your browser and its pages are drawn as thumbnails as you scroll to them. Nothing is uploaded. With several files, every page carries the letter of the file it came from.',
    'Tap pages to select them, or type a range, then use the bar: rotate, delete, restore, duplicate, add a blank page after the selection, or start a new part there. Drag to reorder, or pick pages up with Enter and move them with the arrow keys.',
    'Make PDF copies the pages into a new file in the order shown, with their turns applied, in the background. With split marks it makes one PDF per part and packs them into a ZIP.',
  ],
  faq: [
    {
      q: 'Can I mix pages from different PDFs?',
      a: 'Yes. Add more files at any time and their pages join the end of the grid, labelled A, B, C by file. Drag them anywhere, or select all the pages of a file by tapping its name above the grid. The result is written as one PDF, or as parts if you split it.',
    },
    {
      q: 'How does splitting work?',
      a: 'Select the page that should begin a new part and choose Split here. A dashed line and a "Part 2" label mark the cut. With one or more cuts in place, the download becomes a ZIP holding one PDF per part, numbered in order. Choose Remove split on a marked page to join the parts again.',
    },
    {
      q: 'What size is a blank page?',
      a: 'The same size and orientation as the page it is placed after, so it prints on the same paper. With nothing selected it goes at the end, sized like the last page.',
    },
    {
      q: 'Is anything re-encoded or reduced in quality?',
      a: 'No. Pages are copied as they are and a rotation only changes the angle recorded for the page. Links between pages that stay together keep working, and filled-in form fields still show their values, though they may no longer be editable. The outline (bookmarks) of the original files is not carried over.',
    },
    {
      q: 'Does it work with password-protected PDFs?',
      a: 'You can enter the password to look through a protected file, but its pages cannot be saved: this tool does not remove protection. Delete those pages from the grid to save the rest, or unlock the file first and add it again.',
    },
    {
      q: 'How much can it take?',
      a: 'Up to 20 files of at most 200 MB each, 400 MB together, and 5,000 pages in the grid. Thumbnails are drawn only near the screen and released when far away, so a thousand-page document stays quick to scroll.',
    },
  ],
  accepts: {
    kinds: ['application/pdf'],
    action: 'Reorder, rotate or delete pages',
    intent: 'organize',
    relevance: 70,
    bestFor: ['application/pdf'],
    boostWhen: ['manyPages'],
    demoteWhen: ['encrypted'],
    prefersMany: true,
  },
  produces: { kinds: ['application/pdf', 'application/zip'] },
  limits: {
    maxInputBytes: 200 * 1024 * 1024,
    maxFiles: 20,
    maxTotalBytes: 400 * 1024 * 1024,
    warnBytes: 80 * 1024 * 1024,
  },
});
