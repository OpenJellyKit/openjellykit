import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'file-compare',
  category: 'files',
  title: 'File Compare',
  description:
    'Check whether two files are byte-for-byte identical and find the exact offset where they first differ.',
  intro:
    'Is the download the same as the original? Did the backup copy come through intact? Drop one file on each side and this tool reads both, byte by byte, and tells you whether they match. If they do not, it gives the position of the first difference, the bytes around it from each file, and how many bytes differ in all.\n\nIt works on any kind of file, including ones far too large to open in an editor, and nothing leaves your device.',
  keywords: [
    'identical',
    'byte by byte',
    'binary diff',
    'checksum',
    'verify copy',
    'same file',
    'sha-256',
    'first difference',
  ],
  related: [
    'files/duplicate-file-finder',
    'security/hash-generator',
    'files/hex-viewer',
    'text/text-diff',
  ],
  flags: { needsWorker: true },
  howItWorks: [
    'Both files are read in 4 MB chunks at the same positions, so even very large files never sit in memory whole.',
    'Every byte of one file is compared with the byte at the same position in the other. The result rests on that comparison, not on a hash.',
    'If the files differ, the offset of the first mismatch is reported in decimal and hexadecimal, with eight bytes either side from each file.',
    'Optionally, a SHA-256 digest of each file is computed on the same pass, ready to copy or check against a published checksum.',
  ],
  faq: [
    {
      q: 'Does it compare hashes or the actual bytes?',
      a: 'The actual bytes. SHA-256 digests are shown as well, because they are handy for checking against a published checksum, but the verdict comes from comparing every byte directly.',
    },
    {
      q: 'What does "differing bytes" count?',
      a: 'The number of positions, within the length both files share, where the bytes are not equal. If one file is longer, its extra bytes are reported as the size difference instead.',
    },
    {
      q: 'Can it show every difference, like a text diff?',
      a: 'No. It reports whether the files match, where they first part and how many bytes differ. To see line-by-line changes in text files, use a text diff tool.',
    },
    {
      q: 'How large can the files be?',
      a: 'Each file can be up to 2 GB. They are read in chunks, so memory use stays small, but very large files take as long as it takes your device to read them.',
    },
  ],
  accepts: {
    kinds: ['*'],
    minFiles: 2,
    maxFiles: 2,
    action: 'Check identical',
    intent: 'inspect',
    relevance: 35,
    mixedKinds: true,
  },
  limits: { maxFiles: 2 },
});
