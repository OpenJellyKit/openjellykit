import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'hash-generator',
  category: 'security',
  title: 'Hash Generator',
  description:
    'Compute MD5, SHA-1, SHA-256, SHA-384, SHA-512 and SHA3-256 hashes of text or any file, and check a download against a published hash.',
  intro:
    'Get the checksum of a piece of text or a file of any size in six common algorithms at once. Paste the hash a download page published and the tool tells you whether your file matches it, and under which algorithm.\n\nFiles are read in chunks on a background thread, so even multi-gigabyte files hash without freezing the page or being loaded into memory in one piece.',
  keywords: [
    'hash',
    'checksum',
    'md5',
    'sha1',
    'sha256',
    'sha512',
    'sha3',
    'digest',
    'file checksum',
    'verify download',
    'integrity',
    'fingerprint',
  ],
  related: ['security/password-generator', 'code/base64', 'code/jwt-decoder', 'files/zip-maker'],
  flags: { needsWorker: true },
  howItWorks: [
    'Text is encoded as UTF-8; a file is read from disk four megabytes at a time. Either way the bytes are fed to all six hash functions in one pass.',
    'The work happens in a Web Worker, which keeps the page responsive and reports progress for large files.',
    'A hex hash you provide to compare with is matched against each result ignoring case and the spaces, colons or hyphens that split it into groups. A label or file name pasted along with it, as checksum commands print them, is skipped. A Base64 hash has to be pasted on its own.',
  ],
  faq: [
    {
      q: 'Which algorithm should I use?',
      a: 'SHA-256 for almost everything. MD5 and SHA-1 are broken for security purposes because collisions can be manufactured, though they are still common for spotting accidental file corruption.',
    },
    {
      q: 'Is the file uploaded to compute the hash?',
      a: 'No. It is read directly from your disk by your browser. That is also why there is no size limit other than your patience.',
    },
    {
      q: 'Can I get the original text back from a hash?',
      a: 'No. A hash is one-way by design. The only way to find an input is to guess candidates and hash each one, which is why short or common passwords are still vulnerable.',
    },
  ],
  accepts: {
    kinds: ['*'],
    maxFiles: 1,
    action: 'Hash',
    intent: 'inspect',
    relevance: 25,
  },
  // A file is hashed in chunks and never held in memory, so its size is not limited.
  limits: { maxInputBytes: Number.MAX_SAFE_INTEGER },
});
