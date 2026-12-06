import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'reorder-pdf-pages',
  category: 'pdf',
  title: 'Reorder PDF Pages',
  description:
    'Drag the page thumbnails of a PDF into a new order, or move them with the keyboard, then download the new PDF.',
  intro:
    'When the appendix belongs before the summary, or two scanned sheets went through the feeder the wrong way round, open the PDF and put the pages where they should be. Drag a thumbnail with a mouse or pen, or hold a finger on it until it lifts; select several pages first and they travel together.\n\nEverything can also be done from the keyboard: pick a page up, walk it along with the arrow keys and drop it. Reverse flips the whole document or just the pages you selected, and every move can be undone. Pages are copied as they are, so nothing is re-encoded.',
  keywords: [
    'rearrange pages',
    'move pages',
    'change page order',
    'sort pages',
    'drag and drop',
    'shuffle pages',
    'page sorter',
    'reverse order',
  ],
  related: [
    'pdf/pdf-page-organizer',
    'pdf/reverse-pdf-pages',
    'pdf/delete-pdf-pages',
    'pdf/extract-pdf-pages',
    'pdf/interleave-pdf-scans',
    'pdf/merge-pdf',
  ],
  flags: { heavy: true, needsWorker: true },
  howItWorks: [
    'The PDF is opened in your browser and its pages are drawn as thumbnails as you scroll to them. Nothing is uploaded.',
    'Each page shows its new position, and the one it had when that differs ("3 · was 7"). Dragging near the top or bottom of the screen scrolls the grid, and a bar shows where the pages will land.',
    'Make PDF copies the pages into a new file in the order shown, in the background. Your original file is never changed.',
  ],
  faq: [
    {
      q: 'How do I move a page on a phone or tablet?',
      a: 'Rest a finger on the page for a moment until it lifts, then drag it. A quick swipe still scrolls, so pages do not jump about while you look through the document. To move several pages at once, tap them first, then long-press one of them.',
    },
    {
      q: 'How do I reorder pages with the keyboard?',
      a: 'Tab into the grid and move to a page with the arrow keys. Press Enter or M to pick it up, use the arrow keys to move it one place or one row at a time, then press Enter to drop it or Escape to put it back. Each step is announced to screen readers.',
    },
    {
      q: 'Can I get back to the original order?',
      a: 'Yes. Undo (Ctrl or Command with Z) steps back one move at a time, and Original order puts every page back where the file had it.',
    },
    {
      q: 'Does reordering change the pages themselves?',
      a: 'No. Pages are copied without re-encoding, each with its own size and rotation. Links between pages keep working. The outline (bookmarks) is not carried over, because its entries would point at the old positions.',
    },
    {
      q: 'How large a PDF can it take?',
      a: 'Files up to 200 MB and 5,000 pages. Thumbnails are drawn only for the pages near the screen, so long documents stay quick to scroll. A password-protected PDF can be looked through after you enter its password, but has to be unlocked before a reordered copy can be saved.',
    },
  ],
  accepts: {
    kinds: ['application/pdf'],
    maxFiles: 1,
    action: 'Reorder pages',
    intent: 'organize',
    relevance: 55,
    demoteWhen: ['encrypted'],
  },
  produces: { kinds: ['application/pdf'] },
  limits: { maxInputBytes: 200 * 1024 * 1024, warnBytes: 80 * 1024 * 1024 },
});
