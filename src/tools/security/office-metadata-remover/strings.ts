import { pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

/** Every word this tool shows. Use them as s.<key>; lint rejects text written anywhere else. */
export const s = defineStrings('security/office-metadata-remover', {
  // Options
  anonymise: 'Anonymise reviewers',
  anonymiseHelp:
    'Names on comments and tracked changes become “Author 1”, “Author 2” and so on. The comments and changes themselves are kept.',
  keepTitle: 'Keep title, subject and keywords',
  keepTitleHelp: 'These describe the document rather than the people who worked on it.',
  keepDates: 'Keep dates',
  keepDatesHelp:
    'When off, the created, modified and printed dates, the dates on Word comments and tracked changes, and the file times inside the document are cleared.',

  actionLabel: 'Remove metadata',
  dropTitle: 'Drop Word, Excel or PowerPoint files',
  dropHint: 'DOCX, XLSX and PPTX, as many as you like. The content is not changed.',
  cleaning: 'Removing metadata',

  // Written into the cleaned document in place of real names.
  authorAlias: (n: number) => `Author ${n}`,
  authorInitials: (n: number) => `A${n}`,

  // describe()
  nothingFound: 'No author or company details found',
  found: (list: string) => `Contains ${list}`,
  listJoin: '; ',
  itemAuthor: (name: string) => `author “${name}”`,
  itemLastSaved: (name: string) => `last saved by “${name}”`,
  itemCompany: (name: string) => `company “${name}”`,
  itemManager: (name: string) => `manager “${name}”`,
  itemRevision: (count: string) => `revision ${count}`,
  itemReviewers: (count: number) => pluralize(count, 'reviewer name'),
  itemCustom: 'custom properties',
  itemPath: 'a folder path',
  itemTemplate: (name: string) => `template “${name}”`,
  itemComments: 'document comments field',

  // Errors
  notOffice: 'This is not a Word, Excel or PowerPoint file in the current format.',
  notOfficeDetail: 'DOCX, XLSX and PPTX files are zip archives. This file is not one.',
  oldOrProtected:
    'This file is password-protected or saved in the old Office 97–2003 format, so it cannot be cleaned here.',
  oldOrProtectedDetail:
    'Remove the password, or open it in Office and save it as .docx, .xlsx or .pptx, then try again.',
  notOoxml: 'This zip archive is not a Word, Excel or PowerPoint document.',
  damaged: 'This file is damaged and cannot be read.',
  tooLarge: 'This document is too large to clean in the browser.',
  unreadablePart: (name: string) => `Part of this document (${name}) could not be read.`,
});
