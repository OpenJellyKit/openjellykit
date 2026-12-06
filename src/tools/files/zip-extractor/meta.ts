import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'zip-extractor',
  category: 'files',
  title: 'Zip Extractor',
  description:
    'Open a .zip archive in your browser and download the files inside, one by one or all together, with the archive unpacked on your device.',
  intro:
    'See what is inside a zip archive and take out just the files you need, without installing anything. Drop the archive in and its contents are listed with their sizes, ready to download individually.\n\nThe archive is unpacked in memory on your device. It is a safe way to look inside an attachment before deciding whether to keep any of it.',
  keywords: [
    'unzip',
    'extract zip',
    'open zip',
    'unpack',
    'decompress',
    'zip viewer',
    'zip opener',
    'archive',
    'uncompress',
  ],
  related: [
    'files/zip-maker',
    'security/hash-generator',
    'pdf/merge-pdf',
    'image/image-compressor',
  ],
  flags: { needsWorker: true },
  howItWorks: [
    'The archive’s central directory is read to list every entry, then each file is decompressed into memory.',
    'Folder entries and operating-system clutter such as __MACOSX and .DS_Store are skipped.',
    'Files are offered as individual downloads. "Download all" repacks them into a clean zip that keeps the folder structure.',
  ],
  faq: [
    {
      q: 'Can it open password-protected archives?',
      a: 'No. Encrypted entries cannot be read, and the tool will tell you when an archive is protected or damaged.',
    },
    {
      q: 'Does it support RAR, 7z or tar.gz?',
      a: 'Only zip, which is by far the most common format. Other formats need their own extractors.',
    },
    {
      q: 'Is there a size limit?',
      a: 'The archive and its contents have to fit in your browser’s memory, so a few hundred megabytes is comfortable on a laptop. As a guard against malicious archives, extraction stops if the contents would exceed 2 GB or 10,000 files.',
    },
  ],
  accepts: {
    kinds: ['application/zip'],
    action: 'Extract',
    intent: 'extract',
    relevance: 85,
    bestFor: ['application/zip'],
  },
  produces: { kinds: ['*'] },
  // The archive is read into memory whole, so warn well before the hard ceiling.
  limits: { maxInputBytes: 2048 * 1024 * 1024, warnBytes: 500 * 1024 * 1024 },
});
