import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'folder-size-analyzer',
  category: 'files',
  title: 'Folder Size Analyzer',
  description:
    'Drop a folder to see which files and subfolders take the most space, as sortable tables with each one’s share of the total.',
  intro:
    'Running out of space, or wondering why a project folder is so large? Drop the folder here, or choose it, and the tool adds up the size of every file inside, at every depth. You get the largest files and the largest subfolders, each with its share of the total, and a breakdown by kind and by extension.\n\nOnly the names and sizes of the files are read. Their contents are never opened, so even a folder of many gigabytes is measured in seconds, and nothing leaves this device. Sizes are the sizes of the files themselves, which can differ a little from the space they take on disk.',
  keywords: [
    'disk usage',
    'what is taking up space',
    'largest files',
    'big files',
    'directory size',
    'storage analyzer',
    'free up space',
    'du',
  ],
  related: [
    'files/folder-overview',
    'files/duplicate-file-finder',
    'files/zip-maker',
    'files/file-inspector',
  ],
  howItWorks: [
    'A dropped folder is walked through the browser’s file entries, subfolder by subfolder. Choosing a folder with the button gives the same list through the file picker.',
    'For each file only its path and size are taken. Each size is added to every folder above it, so a folder’s total includes everything inside it.',
    'When everything sits in one top folder, that folder is the whole and is not listed as one of its own parts.',
    'Files are grouped into kinds (images, video, documents and so on) by their extension.',
  ],
  faq: [
    {
      q: 'Why is the total different from what my computer shows?',
      a: 'The tool adds up file sizes. Disks store files in blocks, so the space used on disk is usually a little more, and some systems count in units of 1,000 rather than 1,024. Hidden files are included when the browser hands them over.',
    },
    {
      q: 'Is there a treemap?',
      a: 'Not yet. The tables are sorted by size and show each item’s share of the total, which answers the same question: where the space goes.',
    },
    {
      q: 'How many files can it handle?',
      a: 'Up to 200,000 files at once. Only their names and sizes are kept in memory, so large folders are fine.',
    },
    {
      q: 'Are my files uploaded?',
      a: 'No. Their contents are never even read. The names and sizes stay in this tab and are gone when you close it.',
    },
  ],
  accepts: {
    kinds: ['*'],
    minFiles: 2,
    action: 'Find the biggest files',
    intent: 'inspect',
    relevance: 20,
    boostWhen: ['fromFolder'],
    mixedKinds: true,
    prefersMany: true,
  },
  limits: { maxFiles: 200_000 },
});
