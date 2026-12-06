import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'file-inspector',
  category: 'files',
  title: 'File Inspector',
  description:
    'Find out what any file really is from its bytes, with its size, date, details from inside it and a hex preview of its header.',
  intro:
    'Drop any file to see what it actually contains. The tool reads the signature bytes at the start of the file, names the format (about 90 are recognised, from PNG and PDF to SQLite, ELF and Word documents), and tells you whether the extension agrees. It then lists the size, the last-modified date the browser reports, details stored inside the file such as image dimensions, audio sample rate, ZIP entry count or the architecture of a program, and the first 64 bytes in hex.\n\nOnly the first 256 KB and the last 64 KB of the file are read, on this device, so even a file of many gigabytes is inspected at once and nothing is uploaded.',
  keywords: [
    'what is this file',
    'file signature',
    'magic bytes',
    'file metadata',
    'unknown file',
    'file format',
    'identify file',
    'file header',
    'mime type',
    'wrong extension',
  ],
  related: [
    'files/file-type-detector',
    'files/hex-viewer',
    'files/mime-type-lookup',
    'security/hash-generator',
    'security/exif-viewer',
    'files/zip-extractor',
  ],
  howItWorks: [
    'The first 256 KB and the last 64 KB of the file are read with slices, so its size makes no difference to the speed.',
    'The leading bytes are compared with the published signatures of each format. ZIP files are told apart (Word, Excel, EPUB, JAR and others) by the names in their directory; MP4, HEIC and AVIF by their brand.',
    'For common formats the header is decoded further: dimensions of images, channels and sample rate of WAV and FLAC audio, entry count of ZIP archives, version of PDF files, architecture of programs.',
    'If no signature matches, the bytes are checked for valid UTF-8 text, and for JSON, XML, SVG or HTML in it.',
  ],
  faq: [
    {
      q: 'Why does the tool say my file is a ZIP when it is a Word document?',
      a: 'Modern Office files, EPUB books, JAR and APK packages are all ZIP archives inside. The tool looks for the names that each of them stores, and when it cannot see them it reports the container and marks the extension as the same family rather than as wrong.',
    },
    {
      q: 'Which dates can it show?',
      a: 'Browsers give a web page only the last-modified date of a file, so that is the one shown. Creation dates are not available. Dates stored inside the file itself, such as the one in a gzip header, are listed under the details.',
    },
    {
      q: 'Can it be fooled?',
      a: 'Yes. A signature is a strong hint, not a proof: someone can write the bytes of a PNG header in front of anything. The check is good at catching renamed and mislabelled files, not at verifying that a file is complete or safe to open.',
    },
    {
      q: 'Is the file uploaded?',
      a: 'No. The file is read on this device, and only its first 256 KB and last 64 KB. Nothing is sent anywhere.',
    },
  ],
  accepts: {
    kinds: ['*'],
    minFiles: 1,
    maxFiles: 1,
    action: 'Inspect file',
    intent: 'inspect',
    relevance: 35,
    boostWhen: ['unknown'],
  },
  limits: { maxInputBytes: 64 * 1024 ** 3 },
});
