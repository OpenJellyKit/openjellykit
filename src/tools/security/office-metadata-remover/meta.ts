import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'office-metadata-remover',
  category: 'security',
  title: 'Office Document Metadata Remover',
  description:
    'Strip author names, company, revision count, reviewer names and other hidden metadata from Word, Excel and PowerPoint files.',
  intro:
    'Every Word, Excel and PowerPoint file carries details you never typed into it: who created it and who saved it last, the company and manager from the Office licence, how many times it was revised, the template it came from, and the names on every comment and tracked change. Drop your DOCX, XLSX or PPTX files here before you send them outside your organisation.\n\nThe metadata is removed from inside the file and nothing else is touched: text, images, formulas and slides keep their exact bytes, and the file keeps its name and format. Each file shows what it contains before you clean it. Nothing is uploaded.',
  keywords: [
    'remove author from word',
    'docx metadata',
    'xlsx metadata',
    'pptx metadata',
    'document properties',
    'anonymize document',
    'remove personal information',
    'inspect document',
    'tracked changes author',
    'company name',
    'scrub metadata',
  ],
  related: [
    'security/exif-remover',
    'security/text-redactor',
    'security/exif-viewer',
    'files/zip-extractor',
  ],
  flags: { needsWorker: true },
  howItWorks: [
    'A DOCX, XLSX or PPTX file is a zip archive of XML parts. Only the parts that hold metadata are opened and rewritten; every other part, including all images and embedded files, is copied byte for byte.',
    'From the document properties it removes the author, last saved by, revision number, comments, category, status, company, manager, template, editing time and the program that saved it. Custom properties are emptied.',
    'In Word files it also removes revision session ids and the path of an attached template; in Excel files, the folder the workbook was last saved in. Names on comments and tracked changes become “Author 1”, “Author 2”, keeping each reviewer distinct.',
    'Unless you keep them, the created, modified and printed dates, the dates on Word comments and tracked changes, and the time stamps of the parts inside the file are cleared.',
  ],
  faq: [
    {
      q: 'Are my comments and tracked changes deleted?',
      a: 'No. They stay in the document, so a reviewer can still read and accept them; only the names on them are replaced. To get rid of them, accept or delete them in Office first.',
    },
    {
      q: 'What is not removed?',
      a: 'Anything in the content itself: text, hidden text, speaker notes, cell values, names inside headers or footers, the name Excel types at the start of each note, and embedded files or pictures (which may carry metadata of their own). Data a document library stores alongside the file in its customXml folder is also left as it is.',
    },
    {
      q: 'Can it clean .doc, .xls or .ppt files, or password-protected ones?',
      a: 'No. The old Office 97–2003 formats and files protected with a password to open are stored differently. Save them as DOCX, XLSX or PPTX without a password first.',
    },
    {
      q: 'How large can the files be?',
      a: 'Up to 200 MB each, 100 files and 1 GB in all at a time. Large files are quick because pictures and other media are copied, not unpacked.',
    },
  ],
  accepts: {
    kinds: [
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    ],
    minFiles: 1,
    action: 'Remove author metadata',
    intent: 'protect',
    relevance: 50,
    prefersMany: true,
  },
  produces: {
    kinds: [
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    ],
  },
  limits: { maxInputBytes: 200 * 1024 * 1024, maxFiles: 100, maxTotalBytes: 1024 ** 3 },
});
