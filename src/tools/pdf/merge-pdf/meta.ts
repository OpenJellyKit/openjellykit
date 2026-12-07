import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'merge-pdf',
  category: 'pdf',
  title: 'Merge PDF',
  description:
    'Combine several PDF files into one document, in the order you choose, without uploading them; pages are copied exactly, never recompressed.',
  intro:
    'Join PDFs into a single file: contracts with their appendices, scanned pages into one document, a month of invoices into one attachment. Add the files, arrange them with the arrow buttons, and download the result.\n\nPages are copied exactly as they are, so text stays selectable and nothing is recompressed. Because the merge happens on your device, it is suitable for documents you would not want to hand to an online service.',
  keywords: [
    'merge pdf',
    'combine pdf',
    'combine documents',
    'join pdf',
    'pdf merger',
    'concatenate pdf',
    'append pdf',
    'pdf binder',
    'put pdfs together',
    'document',
  ],
  related: [
    'pdf/split-pdf',
    'pdf/compress-pdf',
    'pdf/pdf-editor',
    'pdf/compare-pdfs',
    'pdf/pdf-to-images',
    'files/zip-maker',
  ],
  flags: { heavy: true },
  howItWorks: [
    'Each PDF is parsed in your browser and its pages are copied, along with the fonts and images they use, into a new document.',
    'Files are joined top to bottom in the order shown in the list. Use the arrows to rearrange them before merging.',
    'The merged document is written out and offered as a download. The originals are not modified.',
  ],
  faq: [
    {
      q: 'Is there a limit on the number or size of files?',
      a: 'Up to 500 files at a time. There is no fixed size limit below what a browser can open, but everything is held in memory while merging, so a few hundred megabytes in total is comfortable on a typical laptop. A file over 150 MB is taken with a warning.',
    },
    {
      q: 'Why was one of my files left out?',
      a: 'It is encrypted. That covers PDFs that ask for a password, and also ones that open freely but restrict printing, copying or editing. This tool cannot read either kind: the file list marks such a file as soon as you add it, and the merge goes ahead with the rest. Remove the protection first to include it.',
    },
    {
      q: 'Will bookmarks, links and form fields survive?',
      a: 'Links are kept, both to web addresses and to other pages of the same file. Document-level features such as the bookmark outline and interactive form logic belong to each original file and are not carried into the merged document.',
    },
    {
      q: 'Does merging lower the quality of my PDFs?',
      a: 'No. Pages are copied into the new file as they are, not printed or re-rendered, so text stays sharp and selectable, images keep their resolution and fonts are carried along. The merged file is roughly the sum of the originals.',
    },
  ],
  accepts: {
    kinds: ['application/pdf'],
    minFiles: 2,
    action: 'Merge',
    intent: 'organize',
    relevance: 92,
    demoteWhen: ['encrypted'],
    prefersMany: true,
  },
  produces: { kinds: ['application/pdf'] },
  limits: { maxFiles: 500, warnBytes: 150 * 1024 * 1024 },
});
