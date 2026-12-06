import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'file-type-detector',
  category: 'files',
  title: 'File Type Detector',
  description:
    'Check whether a file is what its extension claims by reading its signature bytes, and catch files that were renamed.',
  intro:
    'A file called invoice.pdf can be a ZIP, a picture or a program: the extension is only part of the name. This check ignores the name and reads the bytes the format itself writes at the start of the file, then tells you plainly whether the two agree, and what the file really is when they do not.\n\nUse it on an attachment that will not open, a download with no extension, or a file whose type you want to confirm before sending it on. It reads only the start and end of the file, on this device.',
  keywords: [
    'real file type',
    'check file extension',
    'renamed file',
    'fake extension',
    'magic number',
    'file signature check',
    'no extension',
    'what format is this',
  ],
  faq: [
    {
      q: 'What does "same family, not confirmed" mean?',
      a: 'Some formats are built on a shared container: Word, Excel and EPUB files are ZIP archives, and MP4, MOV and HEIC share one layout. When the extension names another member of the same family and the check cannot see which one it is, it says so instead of calling the file wrong.',
    },
    {
      q: 'The check says text. Is that right for a CSV or JSON file?',
      a: 'Yes. Text formats have no signature bytes, so the check confirms that the content is valid UTF-8 text and recognises JSON, XML, SVG and HTML by their opening. A CSV under a .csv name counts as a match.',
    },
    {
      q: 'Can I check several files at once?',
      a: 'One at a time. Drop the next file to replace the current one; nothing is kept between checks.',
    },
  ],
  accepts: {
    kinds: ['*'],
    minFiles: 1,
    maxFiles: 1,
    action: 'Identify file type',
    intent: 'inspect',
    relevance: 40,
    boostWhen: ['unknown', 'mismatch'],
  },
  preset: { of: 'files/file-inspector', values: { view: 'type' } },
});
