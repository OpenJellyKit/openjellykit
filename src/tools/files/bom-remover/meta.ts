import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'bom-remover',
  category: 'files',
  title: 'Byte Order Mark (BOM) Remover',
  description:
    'Find and remove the invisible byte order mark at the start of UTF-8, UTF-16 or UTF-32 text files, or add a UTF-8 one where a program expects it.',
  intro:
    'A byte order mark is a few invisible bytes at the very start of a text file that announce its encoding. Some programs need it: certain spreadsheet programs open a UTF-8 CSV correctly only when it has one. Many others choke on it: shell scripts with a broken first line, JSON parsers that reject the file, a stray "ï»¿" at the top of a web page, or a first CSV column whose name no longer matches.\n\nDrop one file or a whole batch. Each file is listed with the mark it carries, if any. Removing takes off exactly those bytes and leaves every other byte as it was; adding puts a UTF-8 mark in front of files that are valid UTF-8 and do not have one yet.',
  keywords: [
    'bom',
    'utf-8 bom',
    'strip bom',
    'ef bb bf',
    'zero width no-break space',
    'utf-8 with signature',
    'csv encoding',
    'feff',
  ],
  related: [
    'files/line-ending-converter',
    'files/text-encoding-converter',
    'files/file-type-detector',
    'files/hex-viewer',
    'data/csv-cleaner',
  ],
  howItWorks: [
    'The first few bytes of each file are compared with the five Unicode marks: EF BB BF for UTF-8, FF FE and FE FF for UTF-16, and FF FE 00 00 and 00 00 FE FF for UTF-32.',
    'Removing returns the file without those bytes. Nothing after them is decoded or rewritten, so the rest of the file is identical to the original.',
    'Adding checks that the file decodes as UTF-8 and has no mark of any kind, then writes EF BB BF in front of it.',
  ],
  faq: [
    {
      q: 'Why does my file start with ï»¿?',
      a: 'Those three characters are a UTF-8 byte order mark read by a program that assumed a different encoding. Removing the mark makes them disappear.',
    },
    {
      q: 'Should I remove the mark from a UTF-16 file?',
      a: 'Only if the program that reads it expects UTF-16 without one. Without the mark, most programs cannot tell UTF-16 from other text, so the file may open as gibberish. For UTF-8 files the mark is almost never needed.',
    },
    {
      q: 'What happens to a file that has no mark?',
      a: 'When removing, it is reported as having nothing to remove and no copy is made. When adding, a file that is already marked, is UTF-16 or UTF-32, or is not valid UTF-8 is refused with the reason, rather than mislabelled.',
    },
    {
      q: 'How large can the files be?',
      a: 'Up to 500 MB each. Each file is read into memory in this browser, changed and offered back as a download; nothing is uploaded.',
    },
  ],
  accepts: {
    kinds: ['textual'],
    action: 'Remove byte order mark',
    intent: 'edit',
    relevance: 10,
    boostWhen: ['hasBom'],
  },
  produces: { kinds: ['textual'] },
  limits: { maxInputBytes: 500 * 1024 * 1024, warnBytes: 100 * 1024 * 1024 },
});
