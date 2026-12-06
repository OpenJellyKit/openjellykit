import { pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

/** Every word this tool shows. Use them as s.<key>; lint rejects text written anywhere else. */
export const s = defineStrings('pdf/pdf-version-checker', {
  dropTitle: 'Drop a PDF here',
  dropHint: 'Read on this device. Nothing is uploaded.',
  resultTitle: 'Version report',
  emptyHint: 'Choose a PDF to see its version, encryption, tagging and fast web view.',
  readingFile: 'Reading the file',

  summary: (version: string) => `This file is PDF ${version}.`,
  summaryEncrypted: (version: string) => `This file is PDF ${version} and is encrypted.`,

  version: 'Version',
  encrypted: 'Encrypted',
  tagged: 'Tagged',
  fastWebView: 'Fast web view',
  yes: 'Yes',
  no: 'No',
  unknown: 'Unknown',

  versionSection: 'Version',
  headerVersion: 'Header',
  catalogVersion: 'Catalog override',
  catalogVersionHint:
    'The document catalog declares a later version than the header, and readers go by the later one.',
  bytesBeforeHeader: 'Bytes before the header',
  bytesBeforeHeaderHint:
    'Something was written in front of the PDF data. Most readers cope; strict validators do not.',
  revisions: 'Saved revisions',
  revisionsHint: (updates: number) =>
    `Changed ${pluralize(updates, 'time')} by incremental update after it was first written; earlier versions may still be inside the file.`,
  fileSize: 'File size',

  encryptionSection: 'Encryption',
  notEncrypted: 'Not encrypted',
  method: 'Method',
  aes: (bits: string) => `AES, ${bits}-bit key`,
  rc4: (bits: string) => `RC4, ${bits}-bit key`,
  noCipher: 'Encryption dictionary with no cipher',
  unknownMethod: 'Not recognised',
  handler: 'Security handler',
  passwordHandler: 'Password (Standard)',
  rc4Weak:
    'RC4 encryption is obsolete and can be broken quickly. Re-protect the file with AES if it matters.',
  permissionsSection: 'Permissions set by the author',
  allowed: 'Allowed',
  notAllowed: 'Not allowed',
  printing: 'Printing',
  printHighQuality: 'High-quality printing',
  modifying: 'Changing the document',
  copying: 'Copying text and images',
  annotating: 'Comments and form filling',
  fillingForms: 'Filling in forms',
  accessibility: 'Text for screen readers',
  assembling: 'Inserting, rotating and deleting pages',
  permissionsNote:
    'Permissions are a request to the reader software. They are only enforced by readers that choose to honour them.',
  metadataLeftOpen:
    'The metadata was left unencrypted, so its title and other details are readable.',
  lockedNote:
    'The objects of this file are encrypted, so tagging, language and standard claims cannot be read without the password.',

  accessibilitySection: 'Accessibility',
  taggedYes: 'Yes: has a structure tree for screen readers',
  taggedMarkedOnly: 'Marked as tagged, but no structure tree was found',
  taggedTreeOnly: 'Has a structure tree, but is not marked as tagged',
  taggedNo: 'No',
  taggedNoHint: 'Untagged PDFs are read by screen readers as loose text, often in the wrong order.',
  suspects: 'The producer flagged its tags as possibly wrong (Suspects).',
  language: 'Language',
  notSet: 'Not set',
  unreadableEncrypted: 'Cannot be read: encrypted',

  webSection: 'Fast web view',
  linearized: 'Linearized',
  linearizedYes: 'Yes: the first page can show before the whole file arrives',
  linearizedStale:
    'Was linearized, but the file changed afterwards, so fast web view no longer works',
  linearizedNo: 'No',
  pagesDeclared: 'Pages declared',

  standardsSection: 'Standards claimed',
  pdfa: 'PDF/A (archiving)',
  pdfx: 'PDF/X (print exchange)',
  pdfua: 'PDF/UA (accessibility)',
  pdfaValue: (claim: string) => `PDF/A-${claim}`,
  pdfuaValue: (part: string) => `PDF/UA-${part}`,
  noneClaimed: 'None claimed',
  claimsNote:
    'These are what the file says about itself in its metadata. This tool does not validate them.',
});
