import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'pdf-bookmarks-editor',
  category: 'pdf',
  title: 'PDF Bookmarks Editor',
  description:
    'View, add, rename, nest, reorder and delete the bookmarks of a PDF, each pointing at a page, then save an edited copy.',
  intro:
    'Bookmarks, also called the outline, are the clickable table of contents PDF readers show beside the pages. A long report, manual or scanned book is far easier to use with them, and a document assembled from several files often ends up with none, or with stale ones. This tool lists a PDF’s bookmarks as an indented list: rename them, point them at another page, add new ones, nest them under each other, move them up and down, or delete them.\n\nSaving writes a new outline into a copy of the file. Bookmarks whose page you did not change keep their original zoom and position, and ones that open a web address or another file are kept as they are.',
  keywords: [
    'pdf outline',
    'pdf table of contents',
    'add bookmarks to pdf',
    'rename pdf bookmarks',
    'delete pdf bookmarks',
    'nest bookmarks',
    'pdf navigation',
    'pdf sidebar',
  ],
  related: [
    'pdf/merge-pdf',
    'pdf/split-pdf',
    'pdf/pdf-metadata-editor',
    'pdf/pdf-structure-inspector',
    'pdf/add-pdf-page-numbers',
  ],
  flags: { needsWorker: true },
  howItWorks: [
    'pdf-lib reads the outline in a background worker, following each bookmark to the page it opens, including bookmarks that use named destinations.',
    'A bookmark belongs to the closest one above it that sits one level further out. Nesting moves a bookmark under the one above; moving it out places it right after its parent.',
    'Saving replaces the whole outline. The old entries are removed from the file, so a deleted title does not linger inside it.',
    'A new or moved bookmark opens its page at the top, keeping the reader’s zoom. Unchanged ones keep exactly what they had.',
  ],
  faq: [
    {
      q: 'Will my bookmarks keep their zoom and colors?',
      a: 'Yes for every bookmark whose page you leave alone: its original destination is copied as it was, and so are any color and bold or italic style. Pointing a bookmark at a different page opens that page at the top at the reader’s current zoom.',
    },
    {
      q: 'What happens to bookmarks that link to a website?',
      a: 'They are listed and kept exactly as they are, link included. You can rename, move or delete them, or point them at a page of this file instead.',
    },
    {
      q: 'How many bookmarks can it handle?',
      a: 'Up to 10,000, nested up to 32 levels deep. A larger or looping outline is read up to that point, the tool says so, and saving keeps only what was shown.',
    },
    {
      q: 'Does it change anything else in the PDF?',
      a: 'Only the outline and, if you leave the option on, the setting that asks readers to open the bookmarks panel. Pages, text, forms and metadata are untouched. Encrypted PDFs are refused; remove the protection first.',
    },
  ],
  accepts: {
    kinds: ['application/pdf'],
    maxFiles: 1,
    action: 'Edit bookmarks',
    intent: 'edit',
    relevance: 20,
    demoteWhen: ['encrypted'],
  },
  produces: { kinds: ['application/pdf'] },
  limits: { maxInputBytes: 300 * 1024 * 1024, warnBytes: 80 * 1024 * 1024 },
});
