import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'zip-browser',
  category: 'files',
  title: 'ZIP Browser',
  description:
    'Look inside a ZIP archive as a folder tree with sizes, compression and dates, and preview single files without unpacking it.',
  intro:
    'See what an archive holds before you extract anything. Drop a ZIP (or a .docx, .xlsx, .pptx, .epub or .jar, which are ZIP archives too) and its folders and files appear as a tree, with each file’s size, packed size, space saved and recorded date, and totals for every folder.\n\nOnly the directory at the end of the archive is read when it opens, so even a large archive lists quickly. Press Preview next to a file to decompress just that one: text is shown as text, common images as a picture, anything else as a hex dump, and you can download it on its own.',
  keywords: [
    'zip viewer',
    'list zip contents',
    'peek inside zip',
    'archive explorer',
    'compression ratio',
    'docx internals',
    'epub contents',
    'jar contents',
    'open zip online',
    'unzip preview',
  ],
  related: [
    'files/zip-extractor',
    'files/zip-maker',
    'files/file-inspector',
    'files/hex-viewer',
    'files/folder-size-analyzer',
  ],
  howItWorks: [
    'The end-of-archive record is found in the last 64 KB of the file, and the central directory it points to is read. Nothing else is read to build the list.',
    'Folders are built from the stored paths, sorted folders first and in natural order, with sizes added up from the files beneath them.',
    'Preview reads one entry’s bytes as a slice of the file, decompresses it, and checks its size and CRC-32 against the directory before showing it.',
    'ZIP64 archives, archive comments, self-extracting archives with a stub in front, and names in UTF-8 or the old DOS code page are all handled.',
  ],
  faq: [
    {
      q: 'Does it extract the whole archive?',
      a: 'No. Opening an archive reads only its directory. A file is decompressed only when you preview it, one at a time. To take everything out at once, use the ZIP extractor.',
    },
    {
      q: 'Which files can it preview?',
      a: 'Entries stored plainly or with Deflate, which is almost every ZIP, up to 32 MB unpacked each. Text in UTF-8 is shown (the first 200,000 characters), PNG, JPEG, GIF, WebP and BMP images are shown as pictures, and anything else as a hex dump of its first 512 bytes. SVG files are shown as text, never run.',
    },
    {
      q: 'Can it open encrypted or split archives?',
      a: 'An encrypted archive is listed with its names and sizes, but its files cannot be previewed. Split (multi-volume) archives and formats other than ZIP, such as RAR or 7z, are not supported.',
    },
    {
      q: 'What time zone are the dates in?',
      a: 'None. ZIP records the local time on the computer that made the archive, without a zone, and the tool shows it exactly as recorded.',
    },
    {
      q: 'Is there a size limit?',
      a: 'Archives up to 4 GB can be opened, with up to 100,000 entries. Because only the directory is read, the size of the archive matters much less than the number of entries.',
    },
  ],
  accepts: {
    kinds: [
      'application/zip',
      'application/epub+zip',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'application/vnd.openxmlformats-officedocument.presentationml.presentation',
      'application/java-archive',
    ],
    minFiles: 1,
    maxFiles: 1,
    action: 'Browse contents',
    intent: 'inspect',
    relevance: 60,
    bestFor: ['application/zip'],
  },
  produces: { kinds: ['*'] },
  limits: { maxInputBytes: 4 * 1024 * 1024 * 1024 },
});
