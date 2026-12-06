import { defineTool } from '@/lib/tool';

/*
 * A preset: this route renders security/hash-generator, which already hashes a
 * file in chunks and compares against a pasted checksum. It has no code of its own.
 */
export default defineTool({
  slug: 'file-checksum',
  category: 'security',
  title: 'File Checksum Checker',
  description:
    'Check that a download is intact: get its SHA-256, SHA-1 or MD5 checksum and compare it with the published one.',
  intro:
    'Download pages for operating systems, installers and backups often publish a checksum next to the file. Add the file you downloaded, paste that checksum, and you see at once whether they match and under which algorithm.\n\nThe file is read from your disk a piece at a time in the background, so a multi-gigabyte disk image is checked without freezing the page, and it never leaves your device.',
  keywords: [
    'verify download',
    'checksum verify',
    'sha256sum',
    'md5sum',
    'compare hash',
    'file integrity',
    'iso checksum',
    'corrupted download',
  ],
  faq: [
    {
      q: 'Where do I find the checksum to compare with?',
      a: 'On the download page, often labelled SHA256, checksum or hash, or in a file named SHA256SUMS or similar. Copy the line for your file and paste it into the comparison box: a file name or label pasted along with it is ignored.',
    },
    {
      q: 'The checksums do not match. What does that mean?',
      a: 'The file you have is not the one that was published. Usually the download was interrupted or corrupted, so download it again. If it still differs, do not open it: it may have been replaced.',
    },
    {
      q: 'Does a match prove the file is safe?',
      a: 'It proves the file is exactly the one the checksum describes. That protects you if the checksum comes from a source you trust, such as the official site over HTTPS. A checksum published next to a tampered file could be tampered with too.',
    },
    {
      q: 'Is there a size limit?',
      a: 'No fixed limit. The file is hashed in four-megabyte pieces and never loaded whole, so large files take longer but do not run out of memory.',
    },
  ],
  accepts: {
    kinds: ['*'],
    maxFiles: 1,
    action: 'Verify checksum',
    intent: 'inspect',
    relevance: 35,
  },
  preset: { of: 'security/hash-generator', values: { format: 'hex' } },
});
