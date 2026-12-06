import { pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

export const s = defineStrings('engines/pdf-pages', {
  enterPages: 'Enter the pages to use.',
  rangeExample: 'For example: 1-3, 7, 10- or odd, even, last.',
  notAPageOrRange: (token: string) => `“${token}” is not a page or a range of pages.`,
  rangeHelp: 'Use page numbers and dashes (2-5, 8, 12-, -3), or the words odd, even, all or last.',
  notAPageNumber: (token: string) => `“${token}” is not a page number.`,
  pagesStartAt1: 'Page numbers start at 1.',
  pastTheEnd: (token: string) => `“${token}” goes past the end of the document.`,
  documentHas: (pageCount: number) => `This PDF has ${pluralize(pageCount, 'page')}.`,
  runsBackwards: (token: string) => `“${token}” runs backwards.`,
  lowerFirst: 'Write the lower page number first.',
  repeats: (token: string, page: number) => `“${token}” lists page ${page} again.`,
  listEachOnce: 'List each page only once.',
  selectsNothing: (token: string) => `“${token}” matches no pages in this PDF.`,
  tooMany: (limit: number) => `That selects more than ${limit.toLocaleString('en')} pages.`,
  tooManyDetail: 'Use fewer or shorter ranges.',
  noPages: 'This PDF has no pages.',
  passwordProtected: 'This PDF is password protected.',
  namedPasswordProtected: (name: string) => `${name} is password protected.`,
  unlockFirst: 'Remove the password with a PDF unlocking tool first, then try again.',
  encrypted: 'This PDF is encrypted.',
  namedEncrypted: (name: string) => `${name} is encrypted.`,
  cannotReadEncrypted:
    'This tool cannot read encrypted PDFs. Remove the protection first, then try again.',
  restrictedEncrypted:
    'It opens without a password, but its contents are still encrypted to limit printing, copying or editing, and this tool cannot change them. Remove the restrictions first, then try again.',
  unreadable: 'That file could not be read as a PDF.',
  namedUnreadable: (name: string) => `${name} could not be read as a PDF.`,
  mayBeDamaged: 'It may be damaged, or not a PDF at all.',
});
