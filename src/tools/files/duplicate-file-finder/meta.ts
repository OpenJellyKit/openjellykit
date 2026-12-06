import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'duplicate-file-finder',
  category: 'files',
  title: 'Duplicate File Finder',
  description:
    'Find files with identical content in a folder or a set of files, grouped, with the space the extra copies take.',
  intro:
    'Drop a folder, or choose one, and this tool finds every file whose content is an exact copy of another, whatever the files are called. Copies are grouped, the largest waste first, with the space you would get back by keeping one of each.\n\nFiles of different sizes cannot be identical, so only files that share a size are read and hashed. That keeps a scan of a large photo or download folder quick. Nothing is uploaded, and nothing is deleted: you get a list and a CSV report to act on yourself.',
  keywords: [
    'duplicates',
    'identical files',
    'same content',
    'dedupe',
    'clean up folder',
    'free disk space',
    'copies',
    'sha-256',
  ],
  related: [
    'files/file-compare',
    'files/folder-size-analyzer',
    'files/folder-overview',
    'security/hash-generator',
  ],
  flags: { needsWorker: true },
  howItWorks: [
    'Files are first sorted by size. A file whose size no other file shares cannot have a copy, so it is never read.',
    'Each file that shares its size with another is read in 4 MB chunks and its SHA-256 digest computed in a background worker.',
    'Files with the same size and the same digest are grouped as identical. Groups are listed with the largest reclaimable space first.',
    'The full list, with paths, sizes and digests, can be saved as a CSV report.',
  ],
  faq: [
    {
      q: 'Does it delete anything?',
      a: 'No. A web page cannot change your folders. The tool lists the duplicates and you decide what to remove in your file manager.',
    },
    {
      q: 'Can two different files have the same SHA-256?',
      a: 'In principle yes, in practice no: no accidental SHA-256 collision has ever been found. Files grouped here can be treated as identical. To be completely certain about one pair, check it with a byte-by-byte comparison.',
    },
    {
      q: 'Why are empty and hidden files skipped?',
      a: 'Every empty file is identical to every other, and hidden files such as .DS_Store are usually system clutter, so both would bury the copies you care about. Turn either option off to include them.',
    },
    {
      q: 'How many files can it scan?',
      a: 'Up to 20,000 files at a time, each up to 2 GB. Folder drops and the folder button work in current desktop browsers; on phones, choose the files instead.',
    },
  ],
  accepts: {
    kinds: ['*'],
    minFiles: 2,
    action: 'Find duplicates',
    intent: 'inspect',
    relevance: 20,
    boostWhen: ['duplicateSizes'],
    mixedKinds: true,
    prefersMany: true,
  },
  limits: { maxFiles: 20_000 },
});
