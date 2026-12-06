import { pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

/** Every word this tool shows. Use them as s.<key>; lint rejects text written anywhere else. */
export const s = defineStrings('pdf/pdf-font-inspector', {
  dropTitle: 'Drop a PDF here',
  dropHint: 'Read on this device. Nothing is uploaded.',
  resultTitle: 'Fonts',
  emptyHint: 'Choose a PDF to list its fonts and whether each one is embedded.',
  readingFile: 'Reading the file',

  summaryAllEmbedded: (count: number) =>
    `${pluralize(count, 'font')}, all embedded or built into every reader.`,
  summaryMissing: (count: number, missing: number) =>
    `${pluralize(count, 'font')}; ${missing} not embedded, so readers will substitute.`,
  summaryNone: 'No fonts. Nothing on these pages is drawn as text; scanned pages look like this.',
  summaryLocked: 'This PDF is encrypted, and its fonts cannot be read without the password.',
  lockedHint: 'Remove the password with the owner’s permission, then inspect the unlocked copy.',

  fonts: 'Fonts',
  embedded: 'Embedded',
  subset: 'Subset',
  notEmbedded: 'Not embedded',

  font: 'Font',
  type: 'Type',
  encoding: 'Encoding',
  embedding: 'Embedding',
  unicode: 'Unicode map',
  pages: 'Pages',

  unnamed: (resourceName: string) => `(unnamed, ${resourceName})`,
  embeddedSubset: 'Embedded subset',
  embeddedFull: 'Embedded',
  standardFont: 'Not embedded (standard font)',
  substituted: 'Not embedded: substituted',
  yes: 'Yes',
  no: 'No',

  typeType1: 'Type 1',
  typeType1C: 'Type 1 (CFF)',
  typeTrueType: 'TrueType',
  typeType3: 'Type 3',
  typeMMType1: 'Multiple Master',
  typeCidCff: 'Type 0 (CID, CFF)',
  typeCidTrueType: 'Type 0 (CID, TrueType)',
  typeOpenType: (base: string) => `${base}, OpenType`,
  typeOther: (subtype: string) => subtype,
  typeUnknown: 'Unknown',

  encodingBuiltIn: 'Built-in',
  encodingDifferences: (base: string) => `Custom, from ${base}`,
  encodingDifferencesNoBase: 'Custom',
  encodingEmbeddedCMap: 'Embedded CMap',

  substitutedNote: (count: number) =>
    `${pluralize(count, 'font is', 'fonts are')} not embedded. Each reader draws the text with a font of its own that it judges close, so line breaks, spacing and look can differ from the author’s screen, and print shops usually reject such files.`,
  standardNote:
    'The 14 standard fonts (Times, Helvetica, Courier, Symbol, ZapfDingbats) are supplied by every reader, but PDF/A and most print workflows still require them embedded.',
  noUnicodeNote: (count: number) =>
    `${pluralize(count, 'font has', 'fonts have')} no Unicode map. Copying or searching their text may give the wrong characters.`,
  rowsCapped: (shown: number, total: number) =>
    `The table shows the first ${shown} of ${total} fonts, in name order.`,
  truncatedNote:
    'This PDF is very large; the walk through its resources stopped early, so the list may be incomplete.',
  scopeNote:
    'Fonts are found through each page’s resources, including forms, patterns and annotation appearances. A font a page lists but never uses is still shown.',
});
