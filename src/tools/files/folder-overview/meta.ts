import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'folder-overview',
  category: 'files',
  title: 'Folder Overview',
  description:
    'Count the files in a folder by extension and by kind, with the total size of each group and its share of the whole.',
  intro:
    'What is actually in this folder? Drop it here to get an inventory: how many images, videos, documents, archives and code files it holds, how many of each extension, and how much space each group takes. Subfolders at every depth are included.\n\nIt is a quick way to check a download, a backup or a shared drive before you clean it up, archive it or hand it over. Only file names and sizes are read, on this device; no file is opened or uploaded.',
  keywords: [
    'count files by type',
    'file types in folder',
    'folder inventory',
    'extension count',
    'folder summary',
    'how many photos',
    'file statistics',
  ],
  faq: [
    {
      q: 'How does it decide a file’s kind?',
      a: 'By its extension: .jpg and .png count as images, .mp4 and .mov as video, .pdf and .docx as documents, and so on. Files with an extension it does not group are listed under Other, and each extension still has its own row.',
    },
    {
      q: 'Can I sort by the number of files instead of size?',
      a: 'Yes. Change "Sort by" to the number of files or to the name. The rows setting shows up to 500 extensions.',
    },
    {
      q: 'Does it look inside ZIP files?',
      a: 'No. An archive counts as one file of its own type. Open it with the ZIP extractor first to count what is inside.',
    },
  ],
  accepts: {
    kinds: ['*'],
    minFiles: 2,
    action: 'Summarize folder',
    intent: 'inspect',
    relevance: 20,
    boostWhen: ['fromFolder'],
    mixedKinds: true,
    prefersMany: true,
  },
  preset: { of: 'files/folder-size-analyzer', values: { view: 'types' } },
});
