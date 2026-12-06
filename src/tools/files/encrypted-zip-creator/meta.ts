import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'encrypted-zip-creator',
  category: 'files',
  title: 'Password Protected ZIP Creator (AES-256)',
  description:
    'Put files into a password-protected ZIP archive encrypted with AES-256, built on your device so the files and password never leave it.',
  intro:
    'Add the files, type a password and download a ZIP whose contents are encrypted with AES-256, the strong form of ZIP encryption. Duplicate names are numbered rather than overwritten, and formats that are compressed already are stored as they are.\n\nBe aware of what a ZIP password does not cover. The names, sizes and dates of the files inside stay readable to anyone who has the archive, unless you turn on "Hide file names", which packs the files into one inner archive and stores that as the only, encrypted entry. And AES-encrypted ZIPs need an archive program that supports AES: the basic unzip built into some operating systems knows only the old, weak ZIP password scheme and cannot open them.',
  keywords: [
    'encrypt zip',
    'zip with password',
    'password protect files',
    'zip encryption',
    'aes zip',
    'protect folder',
    'lock files',
    'encrypted archive',
  ],
  related: [
    'files/zip-maker',
    'files/zip-extractor',
    'security/encrypt-file',
    'security/password-generator',
    'files/checksum-file-tool',
  ],
  flags: { needsWorker: true },
  howItWorks: [
    'Your password is stretched into keys with PBKDF2 (1,000 rounds of HMAC-SHA1, as the ZIP AES format specifies) using a fresh random salt for every file.',
    'Each file is compressed, then encrypted with AES-256 in counter mode, and sealed with an HMAC so that tampering or a wrong password is detected when it is opened.',
    'With "Hide file names" on, the files are first packed into an ordinary inner ZIP, and that inner ZIP is encrypted as the archive\'s only entry.',
    'The work runs in a background worker on this device. The password is held only in the page while it is open: it is not put in the address, stored or logged.',
  ],
  faq: [
    {
      q: 'What can someone see without the password?',
      a: 'The contents of every file are encrypted, but a ZIP keeps each entry\'s name, size and date in the clear, and so how many files it holds. Turn on "Hide file names" and they see only a single entry called contents.zip, its total size and when the archive was made. Opening it with the password gives contents.zip, an ordinary ZIP that holds your files.',
    },
    {
      q: 'Why can my computer not open the archive?',
      a: 'Some archive programs, including the basic unzip built into some operating systems, understand only the old, weak ZIP password scheme. Open it with an archive program that lists AES-256 ZIP support; many dedicated archive programs, on computers and phones, have it.',
    },
    {
      q: 'How strong is the protection?',
      a: 'AES-256 itself is not the weak point; the password is. The format tries passwords quickly, so use at least 8 characters, and better a phrase of four or more unrelated words. This tool refuses anything shorter than 8 characters. Passwords with accents or emoji are encoded as UTF-8, which some older programs do not expect.',
    },
    {
      q: 'How large can the archive be?',
      a: 'Up to 5,000 files and 2 GB in all. The archive is built in your browser\'s memory, and with "Hide file names" the data is held twice, so on a phone stay well below that.',
    },
  ],
  accepts: {
    kinds: ['*'],
    action: 'Add to an encrypted ZIP',
    intent: 'protect',
    relevance: 40,
    mixedKinds: true,
    prefersMany: true,
  },
  produces: { kinds: ['application/zip'] },
  limits: { maxFiles: 5000, maxTotalBytes: 2048 * 1024 * 1024, warnBytes: 500 * 1024 * 1024 },
});
