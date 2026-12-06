import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'zip-maker',
  category: 'files',
  title: 'Zip File Maker',
  description:
    'Combine files into a single .zip archive in your browser, with a choice of compression level, that opens on any computer or phone.',
  intro:
    'Bundle any set of files into one zip archive that opens on Windows, macOS, Linux and phones without extra software. Drop the files in, name the archive and download it.\n\nBecause the archive is built on your device, it works for confidential documents and for files too large to be worth uploading to a conversion site.',
  keywords: [
    'zip',
    'create zip',
    'compress files',
    'archive',
    'bundle files',
    'zip folder',
    'make zip',
    'compress',
    'pack files',
  ],
  related: [
    'files/zip-extractor',
    'security/hash-generator',
    'image/image-compressor',
    'pdf/merge-pdf',
  ],
  howItWorks: [
    'Each file is read from disk into memory and compressed with the Deflate algorithm, the method every zip reader supports.',
    'Formats that are already compressed, such as JPEG, MP4 and PDF, are stored as they are, since squeezing them again saves almost nothing and costs time.',
    'The entries are written into a standard zip container and handed back to you as a single download.',
  ],
  faq: [
    {
      q: 'Why is my zip barely smaller than the original files?',
      a: 'Photos, videos, music and PDFs are compressed already. Zip helps most with text-like files such as documents, spreadsheets, code and logs, which often shrink by 70% or more.',
    },
    {
      q: 'Can I add a password?',
      a: 'Not here. The classic zip password scheme is weak, and the strong one is not supported by the built-in unzip tools on most systems. To protect files, encrypt them with a dedicated tool first.',
    },
    {
      q: 'What happens to files with the same name?',
      a: 'They are kept and numbered: report.pdf, report (2).pdf and so on, so nothing is overwritten inside the archive.',
    },
    {
      q: 'How many files, and how much data, can one zip hold?',
      a: 'Up to 5,000 files and 2 GB in total. The archive is built in your device’s memory, so above 500 MB you are warned first: a laptop handles that comfortably, while a phone may run short of memory.',
    },
    {
      q: 'Which compression level should I choose?',
      a: 'Normal suits almost everything. Smallest file squeezes text-like files a little further at the cost of time. None stores the files as they are, which is fastest and makes sense when the files are photos, videos or PDFs that will not shrink anyway.',
    },
  ],
  accepts: {
    kinds: ['*'],
    action: 'Add to a ZIP',
    intent: 'organize',
    relevance: 50,
    mixedKinds: true,
    prefersMany: true,
  },
  produces: { kinds: ['application/zip'] },
  // The archive is built in memory, and a classic zip cannot exceed 4 GB.
  limits: { maxTotalBytes: 2048 * 1024 * 1024, maxFiles: 5000, warnBytes: 500 * 1024 * 1024 },
});
