import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'file-splitter-joiner',
  category: 'files',
  title: 'File Splitter and Joiner',
  description:
    'Split a large file into numbered parts of a chosen size, then join the parts back into the original, checked with SHA-256.',
  intro:
    'An email attachment limit, a chat app that refuses large files, an upload form with a size cap: splitting a file into smaller parts gets it through. Choose a part size and the file is cut into parts named file.001, file.002 and so on, with a small .sha256 file holding the checksum of the whole.\n\nTo put it back together, drop all the parts here (and the .sha256 file, if you have it). They are put in order, gaps are reported, and the rebuilt file is compared with the checksum, so you know it is identical to the original. The parts are plain slices of the file, so the same numbered parts can also be joined with "copy /b" on Windows or "cat" on macOS and Linux.',
  keywords: [
    'split file',
    'join files',
    'file chopper',
    'cut large file',
    '001 file',
    'combine parts',
    'chunk file',
    'email attachment size',
  ],
  related: [
    'files/zip-maker',
    'files/checksum-file-tool',
    'files/gzip-tool',
    'files/file-compare',
    'security/hash-generator',
  ],
  howItWorks: [
    'Splitting cuts the file at exact byte positions. Every part is the chosen size except the last, which holds what is left. Nothing is compressed or re-encoded.',
    'The SHA-256 checksum of the whole file is written in the same format as the sha256sum command, so it can be checked with standard tools as well.',
    'Joining sorts parts named name.001, name.002 or name.part1, name.part2 by number, refuses a set with a gap or a repeat, and joins other names in the order you arrange them.',
    'With a checksum file among the parts, the joined file is verified against it and refused if it differs; without one, a checksum of the joined file is offered next to it.',
  ],
  faq: [
    {
      q: 'Can I join parts made by another program?',
      a: 'Yes, if they are plain byte slices with numbered names such as name.001, as most file splitters and archivers make when they split into volumes. Parts from programs that add headers of their own will not rebuild correctly, and a checksum, if you have one, will show it.',
    },
    {
      q: 'Does a 100 MB part mean 100,000,000 bytes?',
      a: 'No: here 1 MB is 1,048,576 bytes and 1 GB is 1,073,741,824 bytes, the way Windows and most file managers count. For email, choose parts well under the limit, as attachments grow by about a third when sent.',
    },
    {
      q: 'How large a file can I split?',
      a: 'Up to 2 GB in total per run, in up to 9,999 parts. The file is not copied into memory; only the checksum reads it, a few megabytes at a time, which takes a little while for very large files.',
    },
    {
      q: 'Is "Download all" the best way to get many parts?',
      a: 'For a few parts it is convenient, but it builds a zip of everything in memory. For large files, download the parts one by one from the list instead.',
    },
  ],
  accepts: {
    kinds: ['*'],
    action: 'Split into parts',
    intent: 'organize',
    relevance: 15,
    boostWhen: ['veryLarge'],
    mixedKinds: true,
  },
  produces: { kinds: ['*'] },
  limits: { maxTotalBytes: 2048 * 1024 * 1024, maxFiles: 9999, warnBytes: 1024 * 1024 * 1024 },
});
