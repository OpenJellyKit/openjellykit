import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'split-pdf-by-size',
  category: 'pdf',
  title: 'Split PDF by File Size',
  description:
    'Split a large PDF into parts that each stay under a size you choose, such as an email attachment or upload limit.',
  intro:
    'A form, a mailbox or a portal turns your PDF away because it is too large. Enter the largest size allowed, and this tool cuts the document into as few parts as it can, each one at or under that size, keeping the pages in order.\n\nEvery part is saved and measured before it is offered, so the sizes are real, not estimates. Pages are copied without re-encoding, so nothing loses quality.',
  keywords: [
    'pdf too large',
    'attachment limit',
    'upload limit',
    'split large pdf',
    'max file size',
    'email pdf',
    'chunk pdf',
    'smaller parts',
  ],
  related: ['pdf/compress-pdf', 'pdf/split-pdf', 'pdf/split-pdf-by-bookmarks', 'pdf/merge-pdf'],
  flags: { heavy: true, needsWorker: true },
  howItWorks: [
    'The PDF is opened in a background worker in your browser, so the page stays responsive and Cancel works at any moment.',
    'For each part, the tool tries a run of pages, saves it and measures it: it lengthens the run while it fits and narrows it down when it does not, until it finds the longest run under your size.',
    'Parts are named in order, such as “report-part-2-of-5.pdf”, and offered together as a zip.',
  ],
  faq: [
    {
      q: 'Why not just divide the file size by the number of parts?',
      a: 'Pages differ a lot in size, and pages share fonts and images, so a part holding half the pages is rarely half the size. Each part here is saved and measured, which is why every part really is under your limit.',
    },
    {
      q: 'What if one page alone is bigger than my limit?',
      a: 'It cannot be split further without changing it, so it becomes a part of its own and its name ends in “over-limit”. Compressing the PDF first is the way to bring such a page down.',
    },
    {
      q: 'How is a megabyte counted?',
      a: 'As 1,048,576 bytes, the way file sizes are shown on this site. Mail systems often encode attachments in a way that makes them about a third larger, so leave some room under an email limit.',
    },
    {
      q: 'Can I split by a number of pages instead?',
      a: 'Yes, with the page range splitter, which cuts a PDF every few pages or at the pages you name.',
    },
    {
      q: 'Are there limits?',
      a: 'Each PDF can be up to 500 MB, with up to 10 files at once. The part size can be from 20 KB to 2,000 MB. A file already under the size you choose is left as it is, with a message. Password-protected PDFs are refused with a message.',
    },
  ],
  accepts: {
    kinds: ['application/pdf'],
    action: 'Split under a size limit',
    intent: 'organize',
    relevance: 30,
    boostWhen: ['large'],
    demoteWhen: ['encrypted'],
  },
  produces: { kinds: ['application/pdf'] },
  limits: { maxInputBytes: 500 * 1024 * 1024, warnBytes: 100 * 1024 * 1024, maxFiles: 10 },
});
