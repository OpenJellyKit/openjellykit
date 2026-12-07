import { pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

/** Every word this tool shows. Use them as s.<key>; lint rejects text written anywhere else. */
export const s = defineStrings('pdf/pdf-structure-inspector', {
  dropTitle: 'Drop a PDF here',
  dropHint: 'Read on this device. Nothing is uploaded.',
  resultTitle: 'Report',
  emptyHint:
    'Choose a PDF for a report on its structure. Switch Report on for its version and security, its fonts or its color spaces.',

  view: 'Report on',
  viewStructure: 'Structure',
  viewVersion: 'Version',
  viewFonts: 'Fonts',
  viewColors: 'Color spaces',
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

  // The Version report.
  versionSummary: (version: string) => `This file is PDF ${version}.`,
  versionSummaryEncrypted: (version: string) => `This file is PDF ${version} and is encrypted.`,

  versionVersion: 'Version',
  versionEncrypted: 'Encrypted',
  versionTagged: 'Tagged',
  versionFastWebView: 'Fast web view',
  versionYes: 'Yes',
  versionNo: 'No',
  versionUnknown: 'Unknown',

  versionVersionSection: 'Version',
  versionHeaderVersion: 'Header',
  versionCatalogVersion: 'Catalog override',
  versionCatalogVersionHint:
    'The document catalog declares a later version than the header, and readers go by the later one.',
  versionBytesBeforeHeader: 'Bytes before the header',
  versionBytesBeforeHeaderHint:
    'Something was written in front of the PDF data. Most readers cope; strict validators do not.',
  versionRevisions: 'Saved revisions',
  versionRevisionsHint: (updates: number) =>
    `Changed ${pluralize(updates, 'time')} by incremental update after it was first written; earlier versions may still be inside the file.`,
  versionFileSize: 'File size',

  versionEncryptionSection: 'Encryption',
  versionNotEncrypted: 'Not encrypted',
  versionMethod: 'Method',
  versionAes: (bits: string) => `AES, ${bits}-bit key`,
  versionRc4: (bits: string) => `RC4, ${bits}-bit key`,
  versionNoCipher: 'Encryption dictionary with no cipher',
  versionUnknownMethod: 'Not recognised',
  versionHandler: 'Security handler',
  versionPasswordHandler: 'Password (Standard)',
  versionRc4Weak:
    'RC4 encryption is obsolete and can be broken quickly. Re-protect the file with AES if it matters.',
  versionPermissionsSection: 'Permissions set by the author',
  versionAllowed: 'Allowed',
  versionNotAllowed: 'Not allowed',
  versionPrinting: 'Printing',
  versionPrintHighQuality: 'High-quality printing',
  versionModifying: 'Changing the document',
  versionCopying: 'Copying text and images',
  versionAnnotating: 'Comments and form filling',
  versionFillingForms: 'Filling in forms',
  versionAccessibility: 'Text for screen readers',
  versionAssembling: 'Inserting, rotating and deleting pages',
  versionPermissionsNote:
    'Permissions are a request to the reader software. They are only enforced by readers that choose to honour them.',
  versionMetadataLeftOpen:
    'The metadata was left unencrypted, so its title and other details are readable.',
  versionLockedNote:
    'The objects of this file are encrypted, so tagging, language and standard claims cannot be read without the password.',

  versionAccessibilitySection: 'Accessibility',
  versionTaggedYes: 'Yes: has a structure tree for screen readers',
  versionTaggedMarkedOnly: 'Marked as tagged, but no structure tree was found',
  versionTaggedTreeOnly: 'Has a structure tree, but is not marked as tagged',
  versionTaggedNo: 'No',
  versionTaggedNoHint:
    'Untagged PDFs are read by screen readers as loose text, often in the wrong order.',
  versionSuspects: 'The producer flagged its tags as possibly wrong (Suspects).',
  versionLanguage: 'Language',
  versionNotSet: 'Not set',
  versionUnreadableEncrypted: 'Cannot be read: encrypted',

  versionWebSection: 'Fast web view',
  versionLinearized: 'Linearized',
  versionLinearizedYes: 'Yes: the first page can show before the whole file arrives',
  versionLinearizedStale:
    'Was linearized, but the file changed afterwards, so fast web view no longer works',
  versionLinearizedNo: 'No',
  versionPagesDeclared: 'Pages declared',

  versionStandardsSection: 'Standards claimed',
  versionPdfa: 'PDF/A (archiving)',
  versionPdfx: 'PDF/X (print exchange)',
  versionPdfua: 'PDF/UA (accessibility)',
  versionPdfaValue: (claim: string) => `PDF/A-${claim}`,
  versionPdfuaValue: (part: string) => `PDF/UA-${part}`,
  versionNoneClaimed: 'None claimed',
  versionClaimsNote:
    'These are what the file says about itself in its metadata. This tool does not validate them.',

  // The Fonts report.
  fontListSummaryAllEmbedded: (count: number) =>
    `${pluralize(count, 'font')}, all embedded or built into every reader.`,
  fontListSummaryMissing: (count: number, missing: number) =>
    `${pluralize(count, 'font')}; ${missing} not embedded, so readers will substitute.`,
  fontListSummaryNone:
    'No fonts. Nothing on these pages is drawn as text; scanned pages look like this.',
  fontListSummaryLocked:
    'This PDF is encrypted, and its fonts cannot be read without the password.',
  fontListLockedHint:
    'Remove the password with the owner’s permission, then inspect the unlocked copy.',

  fontListFonts: 'Fonts',
  fontListEmbedded: 'Embedded',
  fontListSubset: 'Subset',
  fontListNotEmbedded: 'Not embedded',

  fontListFont: 'Font',
  fontListType: 'Type',
  fontListEncoding: 'Encoding',
  fontListEmbedding: 'Embedding',
  fontListUnicode: 'Unicode map',
  fontListPages: 'Pages',

  fontListUnnamed: (resourceName: string) => `(unnamed, ${resourceName})`,
  fontListEmbeddedSubset: 'Embedded subset',
  fontListEmbeddedFull: 'Embedded',
  fontListStandardFont: 'Not embedded (standard font)',
  fontListSubstituted: 'Not embedded: substituted',
  fontListYes: 'Yes',
  fontListNo: 'No',

  fontListTypeType1: 'Type 1',
  fontListTypeType1C: 'Type 1 (CFF)',
  fontListTypeTrueType: 'TrueType',
  fontListTypeType3: 'Type 3',
  fontListTypeMMType1: 'Multiple Master',
  fontListTypeCidCff: 'Type 0 (CID, CFF)',
  fontListTypeCidTrueType: 'Type 0 (CID, TrueType)',
  fontListTypeOpenType: (base: string) => `${base}, OpenType`,
  fontListTypeOther: (subtype: string) => subtype,
  fontListTypeUnknown: 'Unknown',

  fontListEncodingBuiltIn: 'Built-in',
  fontListEncodingDifferences: (base: string) => `Custom, from ${base}`,
  fontListEncodingDifferencesNoBase: 'Custom',
  fontListEncodingEmbeddedCMap: 'Embedded CMap',

  fontListSubstitutedNote: (count: number) =>
    `${pluralize(count, 'font is', 'fonts are')} not embedded. Each reader draws the text with a font of its own that it judges close, so line breaks, spacing and look can differ from the author’s screen, and print shops usually reject such files.`,
  fontListStandardNote:
    'The 14 standard fonts (Times, Helvetica, Courier, Symbol, ZapfDingbats) are supplied by every reader, but PDF/A and most print workflows still require them embedded.',
  fontListNoUnicodeNote: (count: number) =>
    `${pluralize(count, 'font has', 'fonts have')} no Unicode map. Copying or searching their text may give the wrong characters.`,
  fontListRowsCapped: (shown: number, total: number) =>
    `The table shows the first ${shown} of ${total} fonts, in name order.`,
  fontListTruncatedNote:
    'This PDF is very large; the walk through its resources stopped early, so the list may be incomplete.',
  fontListScopeNote:
    'Fonts are found through each page’s resources, including forms, patterns and annotation appearances. A font a page lists but never uses is still shown.',

  // The Color spaces report.
  colorsSummary: (images: number, models: string) =>
    `${pluralize(images, 'image')}; color spaces found: ${models}.`,
  colorsSummaryNoColor: (images: number) => `${pluralize(images, 'image')}; no color spaces found.`,
  colorsSummaryLocked:
    'This PDF is encrypted, and its color spaces cannot be read without the password.',
  colorsLockedHint:
    'Remove the password with the owner’s permission, then inspect the unlocked copy.',
  colorsListJoin: ', ',

  colorsModelGray: 'Gray',
  colorsModelRgb: 'RGB',
  colorsModelCmyk: 'CMYK',
  colorsModelLab: 'Lab',
  colorsModelSpot: 'Spot',
  colorsModelOther: 'Other',

  colorsImages: 'Images',
  colorsImagesTitle: 'Images',
  colorsPage: 'Pages',
  colorsSize: 'Size (px)',
  colorsColorSpace: 'Color space',
  colorsBits: 'Bits',
  colorsCompression: 'Compression',
  colorsPixels: (width: string, height: string) => `${width} × ${height}`,
  colorsNone: 'None',
  colorsUnknownValue: '?',

  colorsCsIcc: (components: string) => `ICC-based, ${components} channels`,
  colorsCsIccNamed: (components: string, profile: string) =>
    `ICC-based, ${components} channels (${profile})`,
  colorsCsIndexed: (colors: string, base: string) => `Indexed, ${colors} colors on ${base}`,
  colorsCsSeparation: (colorant: string, base: string) =>
    `Separation “${colorant}” (alternate ${base})`,
  colorsCsDeviceN: (colorants: string, base: string) => `DeviceN: ${colorants} (alternate ${base})`,
  colorsCsPattern: 'Pattern',
  colorsCsPatternOn: (base: string) => `Pattern on ${base}`,
  colorsCsInImage: 'Embedded in the JPEG 2000 data',
  colorsCsStencil: 'Stencil mask (painted in the fill color)',
  colorsCsNone: 'Not stated',
  colorsWithMask: (label: string) => `${label}, with transparency`,

  colorsOtherTitle: 'Color spaces for artwork and transparency',
  colorsUsedAs: 'Used as',
  colorsSourceResource: 'Named color space',
  colorsSourceShading: 'Gradient (shading)',
  colorsSourceGroup: 'Transparency blending space',

  colorsAnnotationsTitle: 'Annotations',
  colorsAnnotationType: 'Type',
  colorsCount: 'Count',
  colorsPrints: 'Printable',
  colorsPrintsCount: (printable: number, total: number) => `${printable} of ${total}`,

  colorsOutputIntentTitle: 'Output intent',
  colorsOutputCondition: 'Condition',
  colorsOutputProfile: 'Profile',
  colorsOutputType: 'Type',

  colorsRgbNote: (count: number) =>
    `${pluralize(count, 'image is', 'images are')} RGB. For printing on a press, RGB is converted to CMYK by the printer or its software, and saturated colors can shift.`,
  colorsCmykRgbNote:
    'This file mixes RGB and CMYK. That is normal for office printing; for a press, check that the RGB images convert the way you expect.',
  colorsSpotNote: (names: string) => `Spot colors (separate inks): ${names}.`,
  colorsAnnotationsNote: (count: number) =>
    `${pluralize(count, 'annotation is', 'annotations are')} not set to print. Comments and form widgets without the print flag disappear on paper.`,
  colorsNoOutputIntentNote:
    'No output intent: the file does not say which printing condition its colors were prepared for. PDF/X requires one.',
  colorsImageRowsCapped: (shown: number, total: number) =>
    `The table shows the first ${shown} of ${total} images.`,
  colorsTruncatedNote:
    'This PDF is very large; the walk through its resources stopped early, so these lists may be incomplete.',
  colorsScopeNote:
    'Color spaces are read from the images and resources each page reaches, including forms and annotation appearances. Text and vector colors set directly in the drawing instructions, and inline images, are not listed.',
});
