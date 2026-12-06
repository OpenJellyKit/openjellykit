import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'pdf-bates-numbering',
  category: 'pdf',
  title: 'PDF Bates Numbering',
  description:
    'Stamp sequential Bates numbers such as CASE-000101 on every page, continuing across several PDFs, with your own prefix, padding and suffix.',
  intro:
    'Give every page of a document production its own identifier before it goes to the other side or the court. Set a prefix, the first number, how many digits to pad to and an optional suffix, and every page is stamped in turn: CASE-000001, CASE-000002 and so on.\n\nAdd several PDFs and the numbering carries on from one file to the next in the order listed, which you can rearrange. Each file comes back on its own, named after the range it holds, so CASE-000001 to CASE-000045 is easy to log. Everything runs in your browser, so confidential documents never leave your device.',
  keywords: [
    'bates stamp',
    'bates label',
    'legal numbering',
    'document production',
    'discovery',
    'litigation',
    'exhibit numbers',
    'sequential numbering',
    'endorse pages',
  ],
  related: [
    'pdf/add-pdf-page-numbers',
    'pdf/pdf-header-footer',
    'pdf/merge-pdf',
    'pdf/pdf-date-stamp',
    'pdf/watermark-pdf',
  ],
  flags: { heavy: true },
  howItWorks: [
    'The PDFs are opened in your browser in the order listed; nothing is uploaded.',
    'Pages are counted across all the files first, so a number that would need more digits than you allowed is caught before anything is stamped.',
    'Each page gets prefix, zero-padded number and suffix, drawn over the page. Latin letters and digits are real text; characters the standard PDF fonts lack are drawn by your browser and placed as an image.',
    'Each file is saved on its own, with its first and last number in the file name. Several come back together as a zip.',
  ],
  faq: [
    {
      q: 'Does numbering continue across files?',
      a: 'Yes. The second file starts at the number after the last page of the first, and so on, in the order shown in the list. Use the move up and move down buttons beside each file to set the order before you start.',
    },
    {
      q: 'What happens if the numbers run out of digits?',
      a: 'Nothing is stamped, and the tool tells you the highest number needed. Allow more digits or start lower, so every number in the set keeps the same width.',
    },
    {
      q: 'Is the Bates number searchable text?',
      a: 'Yes, for digits and Western European letters, which are written in Helvetica, Times or Courier. A prefix or suffix in another script, such as Greek or Japanese, is placed as an image of the text instead.',
    },
    {
      q: 'Is the rest of the document changed?',
      a: 'No. Only the number is drawn on each page; content, bookmarks, links and form fields are kept. Check that the corner you choose is clear of text on every page.',
    },
    {
      q: 'How many files, and how large?',
      a: 'Up to 100 PDFs at once, each up to 300 MB and 1 GB in all. Encrypted PDFs must be unlocked first.',
    },
  ],
  accepts: {
    kinds: ['application/pdf'],
    minFiles: 1,
    action: 'Add Bates numbers',
    intent: 'edit',
    relevance: 25,
    demoteWhen: ['encrypted'],
    prefersMany: true,
  },
  produces: { kinds: ['application/pdf'] },
  limits: {
    maxInputBytes: 300 * 1024 * 1024,
    maxTotalBytes: 1024 * 1024 * 1024,
    warnBytes: 100 * 1024 * 1024,
    maxFiles: 100,
  },
});
