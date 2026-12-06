import { pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

/** Every word this tool shows. Use them as s.<key>; lint rejects text written anywhere else. */
export const s = defineStrings('pdf/pdf-structure-inspector', {
  dropTitle: 'Drop a PDF here',
  dropHint: 'Read on this device. Nothing is uploaded.',
  resultTitle: 'Structure report',
  emptyHint:
    'Choose a PDF to see its version, encryption, fonts, images, attachments, outline, forms and tagging in one report.',
  readingFile: 'Reading the file',

  summary: (version: string, pages: number) => `PDF ${version}, ${pluralize(pages, 'page')}.`,
  summaryLocked: (version: string) =>
    `PDF ${version}, encrypted. Its contents cannot be read without the password.`,
  lockedHint: 'Remove the password with the owner’s permission, then inspect the unlocked copy.',

  version: 'Version',
  pages: 'Pages',
  fonts: 'Fonts',
  images: 'Images',

  documentSection: 'Document',
  title: 'Title',
  author: 'Author',
  creator: 'Created with',
  producer: 'Produced by',
  fileSize: 'File size',
  pageSize: 'Page size',
  pageSizeValue: (mmWidth: string, mmHeight: string, inWidth: string, inHeight: string) =>
    `${mmWidth} × ${mmHeight} mm (${inWidth} × ${inHeight} in)`,
  pageSizeCount: (size: string, count: number) => `${size}: ${pluralize(count, 'page')}`,
  mixedSizes: (count: number) => `${count} different page sizes`,

  securitySection: 'Security',
  encryption: 'Encryption',
  notEncrypted: 'None',
  encryptedAes: (bits: string) => `AES, ${bits}-bit key`,
  encryptedRc4: (bits: string) => `RC4, ${bits}-bit key`,
  encryptedOther: 'Encrypted (method not recognised)',
  javascript: 'Document JavaScript',
  javascriptYes: 'Yes: runs when the file opens or on document events',
  revisions: 'Saved revisions',
  revisionsHint:
    'More than one means incremental updates; earlier content may still be in the file.',

  structureSection: 'Structure',
  tagged: 'Tagged for accessibility',
  taggedYes: 'Yes',
  taggedPartly: 'Marked, but no structure tree',
  taggedTreeOnly: 'Structure tree, but not marked as tagged',
  language: 'Language',
  outline: 'Bookmarks',
  formFields: 'Form fields',
  xfa: 'Has an XFA form, which many readers cannot show',
  annotations: 'Annotations',
  attachments: 'Attached files',
  linearized: 'Fast web view',
  linearizedStale: 'No (changed after linearizing)',
  yes: 'Yes',
  no: 'No',
  notSet: 'Not set',
  unreadableEncrypted: 'Cannot be read: encrypted',

  fontsSection: 'Fonts',
  fontsEmbedded: 'Embedded',
  fontsStandard: 'Standard, not embedded',
  fontsMissing: 'Not embedded',
  fontsMissingHint: 'Readers substitute these, so text may look or wrap differently.',

  colorSection: 'Color',
  imageModels: 'Image color',
  modelCount: (label: string, count: number) => `${label}: ${count}`,
  modelGray: 'Gray',
  modelRgb: 'RGB',
  modelCmyk: 'CMYK',
  modelLab: 'Lab',
  modelSpot: 'Spot',
  modelOther: 'Other',
  outputIntent: 'Output intent',
  none: 'None',
  listJoin: ', ',

  standardsSection: 'Standards claimed',
  pdfa: 'PDF/A',
  pdfx: 'PDF/X',
  pdfua: 'PDF/UA',
  pdfaValue: (claim: string) => `PDF/A-${claim}`,
  pdfuaValue: (part: string) => `PDF/UA-${part}`,
  noneClaimed: 'None claimed',
  claimsNote:
    'Standard claims come from the file’s own metadata; this tool does not validate them.',

  attachmentsTitle: 'Attached files',
  fileName: 'Name',
  fileSizeColumn: 'Size',
  attachedOn: 'Where',
  documentLevel: 'Document',
  onPage: (page: number) => `Page ${page}`,
  unnamedFile: '(no name)',
  unknownSize: '?',

  annotationsTitle: 'Annotations by type',
  annotationType: 'Type',
  count: 'Count',

  truncatedNote:
    'This PDF is very large; the walk through its resources stopped early, so counts may be low.',
});
