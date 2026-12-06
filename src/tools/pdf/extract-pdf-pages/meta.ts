import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'extract-pdf-pages',
  category: 'pdf',
  title: 'Extract PDF Pages',
  description:
    'Type the pages you want, such as 2-5, 9 or odd, and get a new PDF holding only those pages, in the order you wrote them.',
  intro:
    'Pull a chapter, a signed page or a handful of slides out of a longer PDF into a file of its own. Type the pages as numbers and ranges, or pick odd, even or all, and the new PDF keeps them in the order you wrote them, so "7, 1-3" puts page 7 first.\n\nThe same tool can do the opposite: switch to removing the listed pages and keep everything else. Pages are copied as they are, without re-encoding, so text stays selectable and images keep their quality.',
  keywords: [
    'pull pages out of pdf',
    'save pages as new pdf',
    'page range',
    'select pages',
    'copy pages',
    'pdf subset',
    'keep pages',
    'reorder pages',
  ],
  related: [
    'pdf/split-pdf',
    'pdf/remove-pdf-page-ranges',
    'pdf/extract-odd-even-pages',
    'pdf/reverse-pdf-pages',
    'pdf/rotate-pdf',
    'pdf/merge-pdf',
    'pdf/pdf-page-organizer',
  ],
  flags: { heavy: true },
  howItWorks: [
    'The PDF is opened in your browser. Nothing is uploaded.',
    'Your page list is read group by group: "2-5" is pages two to five, "9-" runs to the last page, "-3" is the first three, and odd, even, all and last work as words.',
    'The chosen pages are copied into a new document in the order you listed them, with their size and rotation unchanged, and offered as one download.',
  ],
  faq: [
    {
      q: 'Can I put the pages in a different order?',
      a: 'Yes. Pages come out in the order you type them, so "5, 1-4" moves page five to the front, and "4-1" lists four pages backwards. Listing a page twice includes it twice.',
    },
    {
      q: 'Do links and form fields survive?',
      a: 'Links between pages you keep still work. Links to pages you left out are dropped, because there is nothing for them to point to. Filled-in form fields on the pages you keep still show their values, though they may no longer be editable. The document outline (bookmarks) is not carried over.',
    },
    {
      q: 'Can I tick pages from thumbnails?',
      a: 'Not in this tool: it works from typed page numbers, as shown in your PDF reader starting at 1. To choose pages by looking at them, use the PDF Page Organizer, which lays every page out as a thumbnail.',
    },
    {
      q: 'Does it work with password-protected PDFs?',
      a: 'No. An encrypted PDF is refused with a message saying whether it needs a password removed or only its editing restrictions lifted. Unlock it first, then extract.',
    },
    {
      q: 'How large a PDF can it take?',
      a: 'Files up to 500 MB. The whole file is read into memory, so very large documents can take a while on a phone; a warning appears above 100 MB.',
    },
  ],
  accepts: {
    kinds: ['application/pdf'],
    maxFiles: 1,
    action: 'Extract pages',
    intent: 'organize',
    relevance: 60,
    boostWhen: ['manyPages'],
    demoteWhen: ['encrypted'],
  },
  produces: { kinds: ['application/pdf'] },
  limits: { maxInputBytes: 500 * 1024 * 1024, warnBytes: 100 * 1024 * 1024 },
});
