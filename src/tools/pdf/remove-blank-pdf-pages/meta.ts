import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'remove-blank-pdf-pages',
  category: 'pdf',
  title: 'Remove Blank Pages from a PDF',
  description:
    'Find the blank or nearly blank pages of a PDF by measuring their ink, review the picks on thumbnails, and save the PDF without them.',
  intro:
    'A duplex scan of one-sided paperwork comes back with every other page empty; a report has the separator sheets still in it. Drop the PDF and every page is drawn small and measured: how much of it is marked compared with the paper. Pages under the setting you choose are marked for removal.\n\nNothing is taken out until you have looked. The marked pages are struck through on the thumbnails and listed with their ink figures, each one a switch, and the pages you keep are copied as they are, so their text and images do not change.',
  keywords: [
    'delete empty pages',
    'blank page detection',
    'scanner blank pages',
    'duplex scan cleanup',
    'remove white pages',
    'strip empty pages',
    'clean up scanned pdf',
    'separator sheets',
  ],
  related: [
    'pdf/delete-pdf-pages',
    'pdf/pdf-page-organizer',
    'pdf/interleave-pdf-scans',
    'pdf/remove-pdf-page-ranges',
    'pdf/compress-pdf',
    'pdf/split-pdf',
  ],
  flags: { heavy: true, needsWorker: true },
  howItWorks: [
    'The PDF is opened by pdf.js in your browser; nothing is uploaded. Each page is drawn, one at a time, with its longer side 500 pixels long, annotations and filled form fields included as a viewer shows them.',
    'Ink is the share of a page’s pixels whose red, green or blue is more than a sixth of the scale away from the paper colour (the most common colour of the page). Faint grey specks, light show-through and pale watermarks stay under that margin; print, pen, strong colour and heavy show-through go over it.',
    'A page is marked as blank when its ink is at or under the setting, 0.01 % to start with. A page with a dark or strongly coloured background is never marked, nor is a page that could not be drawn.',
    'You review the marks on the thumbnails and in the list, switch any of them off or on, and only then save. The kept pages are copied without re-encoding into a new file in a background worker; your original is not changed.',
  ],
  faq: [
    {
      q: 'What does the setting mean, and what should I use?',
      a: 'It is the most ink a page may carry and still count as blank, as a share of the page. At 0.01 % a few specks of dust, a full stop or a lone page number may still count as blank, while a word does not. Ink is counted over the whole page, so a dark edge left by the scanner lid, punch holes or dirt keep an empty side unless you raise it; set it to 0 to mark only pages with no mark at all. Moving it marks the pages again from the measurements, so nothing is drawn twice.',
    },
    {
      q: 'Which pages does it treat as blank, and which not?',
      a: 'It goes by what is drawn. White or invisible text, such as a hidden text layer on an empty scanned page, draws nothing, so that page counts as blank. A faint watermark lighter than the margin counts as paper. A note, stamp or filled form field shows as a viewer draws it, so it is ink; an empty field with no border is not. A dark or strongly coloured page is never marked.',
    },
    {
      q: 'Can it delete a page I need?',
      a: 'Not without you seeing it. Every marked page is struck through on its thumbnail and listed with its ink figure, and a tap, a click or Space keeps it. If every page would go, saving is refused. The new file is a copy; your original stays as it was.',
    },
    {
      q: 'What happens to a protected, damaged or very long PDF?',
      a: 'A password-protected PDF can be opened with its password to look at, but not saved from; remove the protection first. A file that cannot be read says so. Files may be up to 200 MB and 5,000 pages, checked one page at a time with progress and a Stop button.',
    },
    {
      q: 'Does it work offline?',
      a: 'After it has opened one PDF while online, yes: the PDF engine is kept by your browser for next time.',
    },
  ],
  accepts: {
    kinds: ['application/pdf'],
    maxFiles: 1,
    action: 'Remove blank pages',
    intent: 'organize',
    relevance: 45,
    boostWhen: ['scanned', 'manyPages'],
    demoteWhen: ['encrypted'],
  },
  produces: { kinds: ['application/pdf'] },
  limits: { maxInputBytes: 200 * 1024 * 1024, warnBytes: 80 * 1024 * 1024 },
});
