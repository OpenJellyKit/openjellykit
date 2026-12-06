import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'checksum-file-tool',
  category: 'files',
  title: 'Checksum File Creator and Checker',
  description:
    'Create a SHA256SUMS or MD5SUMS list for a batch of files, or check files against one and see which match, changed or are missing.',
  intro:
    'Make the kind of checksum list that ships beside software downloads and backups, or check a set of files against one. Drop the files, choose SHA-256, SHA-512, SHA-384, SHA-1 or MD5, and download a list in the "hash  name" layout of SHA256SUMS and MD5SUMS files, or in the tagged BSD form.\n\nTo check, drop the files with their list. Each listed file is reported in words as matching, changed, missing from the batch or not readable, and files you added that the list does not mention are named too. Files are read in chunks in the background, so a large batch shows progress and can be cancelled; nothing is uploaded.',
  keywords: [
    'sha256sums',
    'md5sums',
    'sha256 checksum file',
    'md5 checksum file',
    'verify download',
    'integrity check',
    'hash list',
    'checksum verification',
    'sha512sums',
    'file hashes',
  ],
  related: [
    'security/hash-generator',
    'files/duplicate-file-finder',
    'files/file-compare',
    'files/zip-maker',
  ],
  flags: { needsWorker: true },
  howItWorks: [
    'Each file is read 4 MB at a time in a background worker and fed to the chosen hash function, so even a multi-gigabyte file never sits in memory whole.',
    'A new list has one line per file, in the order you added them: the digest in lower-case hex, two spaces, then the name. Names holding a backslash or a line break are escaped the way the command-line tools escape them.',
    'When checking, the algorithm of each line is told by the length of its digest (32 hex digits for MD5, 64 for SHA-256 and so on) or by its tag, and only the files the list names are read.',
    'A listed name is matched to a file by its full path, then by the end of its path, then by its file name alone when that is unambiguous. Every outcome is written out, never shown by colour alone.',
  ],
  faq: [
    {
      q: 'Which list formats can it check?',
      a: 'GNU lines ("hash  name", or "hash *name" in binary mode), tagged BSD lines such as "SHA256 (name) = hash", any line ending, and lists wrapped in a PGP clear signature. The signature itself is not checked: only the checksums inside it.',
    },
    {
      q: 'Does a match prove the file is genuine?',
      a: 'It proves the file is byte for byte what the list describes. Whether the list can be trusted is another matter: get it from the publisher over a channel you trust, and check its signature if there is one. MD5 and SHA-1 catch accidental damage but can be forged on purpose; prefer SHA-256 or SHA-512.',
    },
    {
      q: 'How are listed names matched to my files?',
      a: 'By the name and path in the list. Lists usually hold paths relative to their own folder, so files dropped one by one are matched by name; when two of your files share a name, nothing is guessed and the line is reported as missing.',
    },
    {
      q: 'How much can it handle?',
      a: 'Up to 10,000 files of up to 4 GB each at once, and lists of up to 100,000 lines (8 MB). Speed depends on your device and the algorithm; nothing is uploaded, so your connection does not matter.',
    },
  ],
  accepts: {
    kinds: ['*'],
    action: 'Create or check checksums',
    intent: 'inspect',
    relevance: 30,
    boostWhen: ['checksumListPresent'],
    mixedKinds: true,
    prefersMany: true,
  },
  produces: { kinds: ['text/plain'] },
  limits: {
    maxFiles: 10_000,
    maxInputBytes: 4 * 1024 ** 3,
    maxTextBytes: 8 * 1024 * 1024,
  },
});
