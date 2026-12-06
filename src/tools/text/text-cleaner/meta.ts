import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'text-cleaner',
  category: 'text',
  title: 'Text Cleaner',
  description:
    'Tidy messy text in one pass: trim lines, collapse spaces, drop blank or duplicate lines, sort them and strip hidden characters.',
  intro:
    'Text copied out of spreadsheets, PDFs, chat apps and web pages tends to arrive with stray spaces, empty lines, repeated entries and invisible characters that break searches and imports. Tick the clean-ups you want and the result updates as you type.\n\nEach step works line by line and runs in a fixed order, so you always know what you will get. Line endings are kept as they were, so a Windows file stays a Windows file.',
  keywords: [
    'clean text',
    'tidy list',
    'remove blank lines',
    'dedupe',
    'zero width space',
    'invisible characters',
    'collapse whitespace',
    'sort list',
    'normalize text',
    'scrub',
  ],
  related: [
    'text/remove-duplicate-lines',
    'text/sort-lines',
    'text/find-and-replace',
    'text/whitespace-visualizer',
    'text/case-converter',
    'text/line-numbers',
  ],
  howItWorks: [
    'The text is split into lines at any kind of line break, and the ending used in the input is used again in the output.',
    'Clean-ups run in this order: non-printing characters, trimming, collapsing spaces, empty lines, duplicates, and finally the line order.',
    'Duplicates are compared after the earlier steps, keeping the first occurrence. Accented letters typed in different ways count as the same.',
    'Sorting uses your browser language rules, so accented letters sort next to their base letter. Shuffling uses the browser secure random generator.',
  ],
  faq: [
    {
      q: 'Which non-printing characters are removed?',
      a: 'Control characters other than the tab, zero-width spaces, word joiners, soft hyphens, direction marks and stray byte-order marks. Zero-width joiners stay, because emoji such as family groups and several scripts need them.',
    },
    {
      q: 'Does the order of the steps matter?',
      a: 'Yes, and it is always the same: lines are trimmed and spaces collapsed before blank lines and duplicates are judged, so "apple " and "apple" count as duplicates once trimming is on. Sorting comes last.',
    },
    {
      q: 'What does natural order do differently?',
      a: 'It reads runs of digits as numbers, so "file 2" comes before "file 10". Plain A to Z compares character by character and puts "file 10" first.',
    },
    {
      q: 'How much text can it handle?',
      a: 'Up to 5 MB, which is several hundred thousand lines. Everything happens in this browser tab; nothing is uploaded.',
    },
  ],
  accepts: {
    kinds: ['textual'],
    maxFiles: 1,
    action: 'Clean up',
    intent: 'edit',
    relevance: 45,
    bestFor: ['text/plain'],
  },
  produces: { kinds: ['text/plain'] },
  limits: { maxTextBytes: 5 * 1024 * 1024 },
});
