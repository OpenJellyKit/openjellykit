import { pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

/** Every word this tool shows. Use them as s.<key>; lint rejects text written anywhere else. */
export const s = defineStrings('pdf/pdf-accessibility-checker', {
  dropTitle: 'Drop a PDF here',
  dropHint: 'Read on this device. Nothing is uploaded.',
  resultTitle: 'Quick accessibility check',
  emptyHint:
    'Choose a PDF to check its tags, language, title, alternative text, tab order, fonts and more. Each result says what was read and what to do.',
  readingFile: 'Reading the file',

  // Statuses: a word and a symbol, never color alone.
  pass: '✓ Pass',
  fail: '✗ Fail',
  unknown: '? Cannot tell',
  statusLine: (status: string, found: string) => `${status}: ${found}`,
  detail: (lookedAt: string, why: string, fix: string) =>
    `Checked: ${lookedAt} Why it matters: ${why} What to do: ${fix}`,
  nothingToDo: 'Nothing.',

  summary: (failed: number, unknown: number, passed: number) =>
    `Quick check: ${failed} failed, ${unknown} could not be checked, ${passed} passed.`,
  summaryLocked:
    'Quick check: this PDF is encrypted, so only its permissions could be checked. Remove the password and check the unlocked copy.',
  failedStat: 'Failed',
  unknownStat: 'Cannot tell',
  passedStat: 'Passed',
  pagesStat: 'Pages',
  noValue: '–',
  caveat:
    'This is a quick automated check of a part of what the PDF/UA standard asks. Passing it does not make a document accessible or conformant. A person still has to check that alternative text is meaningful, that colour contrast is sufficient, that the reading order is logical, and that headings, lists and tables are tagged as what they are.',
  truncatedNote:
    'This file is very large or complex, so the check stopped at its work limit. Counts are lower bounds, and some pages may not have been read.',

  groupMust: (count: number) => `Must fix (${count})`,
  groupShould: (count: number) => `Should fix (${count})`,
  groupUnknown: (count: number) => `Could not tell (${count})`,
  groupPassed: (count: number) => `Passed (${count})`,

  reportTitle: 'Report as Markdown',
  reportHeading: (name: string) => `# Quick accessibility check: ${name}`,
  reportGroup: (title: string) => `## ${title}`,
  reportItem: (title: string, line: string) => `- **${title}**. ${line}`,
  reportDetail: (detail: string) => `  ${detail}`,

  pageList: (list: string) => `page ${list}`,
  pagesList: (list: string) => `pages ${list}`,
  pagesListMore: (list: string, more: number) =>
    `pages ${list} and ${pluralize(more, 'more page')}`,
  listJoin: ', ',
  andMore: (list: string, more: number) => `${list} and ${more} more`,
  encryptedHidden: 'The file is encrypted and its contents cannot be read without the password.',
  contentStopped:
    'The check stopped at its work limit before reading the content of every page, so it cannot say for the rest.',
  contentUnreadable: (pages: string) =>
    `The content of ${pages} could not be read (too large, or compressed in a way this check cannot decode), so it cannot say.`,
  imagesStopped:
    'No images were found so far, but the check stopped at its work limit before reaching every page’s resources, so it cannot say for the rest.',
  structureStopped:
    'The structure tree is too large: the check stopped at its work limit before reading all of it, so it cannot say.',
  objectsUnreadable:
    'The file is encrypted, and objects this check depends on could not be read without the password (they are stored in encrypted form), so it cannot say.',
  encryptedFix: 'Remove the password (with the owner’s permission) and check the unlocked copy.',

  // Tagging
  taggedTitle: 'Tagged PDF',
  taggedLooked: 'the /MarkInfo entry and the structure tree root in the document catalog.',
  taggedPass: (elements: number) =>
    `The document is marked as tagged and its structure tree has ${pluralize(elements, 'element')}.`,
  taggedNone: 'The document is not tagged: it is not marked as tagged and has no structure tree.',
  taggedNoTree: 'The document is marked as tagged, but it has no structure tree.',
  taggedNotMarked: 'The document has a structure tree but is not marked as tagged.',
  taggedEmpty: 'The document is marked as tagged, but its structure tree is empty.',
  taggedSuspect: 'The file says its own tags may be wrong (/Suspects is true).',
  taggedWhy:
    'Tags are what a screen reader reads: they say what is a heading, a paragraph, a list, a table or an image, and in what order. Without them the reader guesses from the drawing order, which often jumbles columns, tables and footnotes.',
  taggedFix:
    'Export the PDF again from the source document with tagging switched on (often called “tagged PDF” or “accessibility” in the export options), or add tags in a PDF editor that can.',

  // Structure types
  rolesTitle: 'Standard structure types',
  rolesLooked: 'every element type in the structure tree, followed through the role map.',
  rolesPass: (types: number) =>
    `All ${pluralize(types, 'element type')} are standard or map to a standard type.`,
  rolesFail: (list: string) => `These types are not standard and are not mapped to one: ${list}.`,
  rolesNoTree: 'There is no structure tree to look at.',
  rolesWhy:
    'Assistive technology knows the standard types (P, H1, Table, Figure…). A custom type it cannot map is read as plain content, so its meaning is lost.',
  rolesFix:
    'Map each custom type to a standard one in the role map, or retag those elements with standard types.',

  // Language
  languageTitle: 'Document language',
  languageLooked: 'the /Lang entry in the document catalog.',
  languagePass: (tag: string, name: string) => `The language is “${tag}” (${name}).`,
  languageMissing: 'No document language is set.',
  languageEmpty: 'A /Lang entry is present but empty.',
  languageMalformed: (tag: string) => `“${tag}” is not a well-formed language tag.`,
  languageUndetermined: (tag: string) => `“${tag}” says the language is undetermined.`,
  languageUnrecognised: (tag: string) =>
    `“${tag}” is well-formed, but this browser does not recognise its language code. It may be a mistake.`,
  languageUnreadable:
    'A language is declared, but the file is encrypted, so its value cannot be read.',
  languageWhy:
    'A screen reader picks its voice and pronunciation from the language. Without it, or with the wrong one, the text is read with the rules of another language and can be hard to follow.',
  languageFix:
    'Set the document language in the PDF’s properties, or in the source document before exporting, as a tag such as “en”, “en-GB” or “fr-CA”.',

  // Title
  titleTitle: 'Document title',
  titleLooked: 'the /Title entry of the document information and the dc:title of the XMP metadata.',
  titlePass: (title: string) => `The title is “${title}”.`,
  titleMissing: 'No title is set.',
  titleUnreadable: 'A title is declared, but the file is encrypted, so it cannot be read.',
  titleXmpUnreadable:
    'The document information has no title, and the file is encrypted, so its XMP metadata, where a title may be, cannot be read.',
  titleWhy:
    'The title is the first thing a screen reader announces when the document opens and when switching between windows. A file name such as “scan_0042.pdf” says little.',
  titleFix: 'Give the document a descriptive title in its properties or metadata.',

  displayTitleTitle: 'Title shown in the window',
  displayTitleLooked: 'the /DisplayDocTitle entry of the /ViewerPreferences in the catalog.',
  displayTitlePass: 'Viewers are told to show the document title rather than the file name.',
  displayTitleFalse: 'Viewers are told to show the file name rather than the title.',
  displayTitleMissing:
    'The file does not tell viewers to show its title, so most show the file name.',
  displayTitleWhy:
    'What a viewer shows in its title bar is what a screen reader announces for the window.',
  displayTitleFix:
    'Turn on “show document title” (initial view or viewer preferences) in a PDF editor.',

  // Figures
  figuresTitle: 'Alternative text for figures',
  figuresLooked:
    'the /Alt and /ActualText entries of every Figure element in the structure tree, and of the elements around it, whose description covers it.',
  figuresPass: (total: number) =>
    total === 1
      ? 'The one figure has alternative text.'
      : `All ${total} figures have alternative text.`,
  figuresNone: 'No figures are tagged.',
  figuresMissing: (without: number, total: number) =>
    `${without} of ${pluralize(total, 'figure')} ${without === 1 ? 'has' : 'have'} no alternative text.`,
  figuresMissingOn: (without: number, total: number, pages: string) =>
    `${without} of ${pluralize(total, 'figure')} ${without === 1 ? 'has' : 'have'} no alternative text (${pages}).`,
  figuresUnreadable: (count: number) =>
    `${pluralize(count, 'figure')} ${count === 1 ? 'declares' : 'declare'} alternative text, but the file is encrypted, so it cannot be read.`,
  figuresUntagged: (images: number) =>
    `The document is not tagged, so none of its ${pluralize(images, 'image')} can carry alternative text.`,
  figuresUntaggedNoImages:
    'The document is not tagged, but it draws no images that need alternative text.',
  figuresWhy:
    'A screen reader cannot see an image. It reads the alternative text instead; without it, the image is skipped or announced only as “image”.',
  figuresFix:
    'Give each meaningful image a short description of what it shows or means. Mark purely decorative images as artifacts instead.',

  // Images outside the tags
  imagesTitle: 'Images outside the tags',
  imagesLooked:
    'every page’s content streams and the forms they draw: whether each image is inside tagged content or marked as an artifact.',
  imagesPass: (tagged: number, artifacts: number) =>
    `Every image is tagged or marked as an artifact (${tagged} tagged, ${artifacts} as artifacts).`,
  imagesNone: 'No images are drawn.',
  imagesFail: (count: number, pages: string) =>
    count === 1
      ? `1 image is drawn outside any tag or artifact (${pages}).`
      : `${count} images are drawn outside any tag or artifact (${pages}).`,
  imagesWhy:
    'An image that is neither tagged nor an artifact is not in the structure at all: a screen reader may skip it silently, or announce it with no description.',
  imagesFix:
    'Tag each meaningful image as a Figure with alternative text, and mark decorative ones as artifacts.',

  // Text outside the tags
  textTitle: 'Text outside the tags',
  textLooked:
    'every page’s content streams and the forms they draw: whether text is drawn inside tagged content or an artifact, and whether marked content opens and closes in pairs.',
  textPass: (pages: number) =>
    `All text on ${pluralize(pages, 'page')} is inside tagged content or an artifact.`,
  textNone: 'No text is drawn. If the pages are scanned images, the text needs recognising first.',
  textFail: (count: number, pages: string) =>
    `${pluralize(count, 'text operation')} ${count === 1 ? 'draws' : 'draw'} outside any tag or artifact (${pages}).`,
  textUnbalanced: (pages: string) => `Marked content does not open and close in pairs (${pages}).`,
  textUntagged: 'The document is not tagged, so none of its text is in the structure.',
  textWhy:
    'Text outside the tags is either missed by a screen reader or read out of order, apart from the structure around it.',
  textFix:
    'Tag the remaining text, or mark page furniture such as running headers and page numbers as artifacts.',

  // Content linked to the tree
  linkedTitle: 'Content linked to the structure tree',
  linkedLooked:
    'the marked-content references in the structure tree, the pages they name, and the parent tree. This shows content is tagged in an order; it does not prove the order is the right one.',
  linkedPass: (refs: number, pages: number) =>
    `The tree points to ${pluralize(refs, 'piece')} of marked content on ${pluralize(pages, 'page')}, and has a parent tree.`,
  linkedNoRefs: 'The tree points to no content at all.',
  linkedNoParentTree: 'There is no parent tree, so content cannot be traced back to its element.',
  linkedMissingPages: (pages: string) =>
    `Content on ${pages} is marked but not reached by the tree.`,
  linkedRepeated: 'Some elements are reached more than once: the tree loops or shares elements.',
  linkedUntagged: 'The document is not tagged, so no content is linked to a structure.',
  linkedWhy:
    'A screen reader reads in the order of the structure tree. Content the tree does not reach has no place in that order.',
  linkedFix:
    'Retag the document in a PDF editor, or export it again with tags, so that every piece of content belongs to an element.',

  // Tab order
  tabsTitle: 'Tab order on pages',
  tabsLooked: 'the /Tabs entry of each page, and which pages carry links, fields or comments.',
  tabsPass: (pages: number) =>
    `Every page with links, fields or comments (${pluralize(pages, 'page')}) uses the structure order.`,
  tabsNoAnnotations:
    'No page has links, fields or comments, so the tab order does not affect anyone here.',
  tabsFail: (pages: string) =>
    `These have links, fields or comments but do not declare the structure order: ${pages}.`,
  tabsWhy:
    'Keyboard and screen-reader users move between links and form fields with Tab. Without the structure order, the order follows the file’s internals and can jump around the page.',
  tabsFix: 'Set the tab order of each page to “use document structure” in a PDF editor.',

  // Headings
  headingsTitle: 'Headings',
  headingsLooked: 'the heading elements (H, H1 to H6 and beyond) in the structure tree, in order.',
  headingsPass: (count: number) => `${pluralize(count, 'heading')}, with no skipped levels.`,
  headingsNone: 'No headings are tagged.',
  headingsShort: (pages: number) =>
    `No headings are tagged. A document of ${pluralize(pages, 'page')} may not need any.`,
  headingsFirst: (level: number) => `The first numbered heading is H${level}, not H1.`,
  headingsSkip: (from: number, to: number) =>
    `A heading level is skipped: H${from} is followed by H${to}.`,
  headingsSkipOn: (from: number, to: number, page: string) =>
    `A heading level is skipped: H${from} is followed by H${to} (${page}).`,
  headingsMixed: 'The document mixes unnumbered H headings with numbered H1–H6 headings.',
  headingsUntagged: 'The document is not tagged, so it has no headings.',
  headingsWhy:
    'Screen-reader users jump from heading to heading to find their way. Missing headings, or levels that jump (H1 then H3), make the outline hard to follow.',
  headingsFix: 'Tag section titles as headings, starting at H1 and going down one level at a time.',

  // Tables
  tablesTitle: 'Table header cells',
  tablesLooked: 'every Table element in the structure tree, for at least one TH cell.',
  tablesPass: (count: number) => `${pluralize(count, 'table')}, each with header cells.`,
  tablesNone: 'No tables are tagged.',
  tablesFail: (without: number, total: number) =>
    `${without} of ${pluralize(total, 'table')} ${without === 1 ? 'has' : 'have'} no header cells.`,
  tablesFailOn: (without: number, total: number, pages: string) =>
    `${without} of ${pluralize(total, 'table')} ${without === 1 ? 'has' : 'have'} no header cells (${pages}).`,
  tablesUntagged: 'The document is not tagged, so tables cannot be found.',
  tablesWhy:
    'Header cells let a screen reader say which column and row a value belongs to. Without them a table is read as a string of unrelated values.',
  tablesFix: 'Tag the header row or column of each data table as TH cells.',

  // Fonts
  fontsTitle: 'Embedded fonts',
  fontsLooked: 'every font the pages’ resources reach.',
  fontsPass: (count: number) =>
    count === 1 ? 'The one font is embedded.' : `All ${count} fonts are embedded.`,
  fontsNone: 'The pages use no fonts.',
  fontsFail: (count: number, names: string) =>
    count === 1
      ? `1 font is not embedded: ${names}.`
      : `${count} fonts are not embedded: ${names}.`,
  fontsStopped:
    'The fonts read so far are embedded, but the check stopped at its work limit before reaching every font, so it cannot say for the rest.',
  unnamedFont: 'unnamed font',
  fontsWhy:
    'A font that is not embedded is replaced by another on each device, which can change how text is drawn and, with unusual encodings, which characters assistive technology reads.',
  fontsFix: 'Export again with “embed all fonts” switched on.',

  // Bookmarks
  bookmarksTitle: 'Bookmarks',
  bookmarksLooked: (threshold: number) =>
    `the document outline (bookmarks). This check expects them from ${threshold} pages up.`,
  bookmarksPass: (items: number) => `The document has ${pluralize(items, 'bookmark')}.`,
  bookmarksShort: (pages: number) =>
    `The document has ${pluralize(pages, 'page')}, so bookmarks are not expected.`,
  bookmarksFail: (pages: number) =>
    `The document has ${pluralize(pages, 'page')} and no bookmarks.`,
  bookmarksWhy:
    'Bookmarks let anyone jump to a section of a long document instead of paging through it.',
  bookmarksFix:
    'Create bookmarks from the headings when exporting, or add them with a bookmarks editor.',

  // PDF/UA identifier
  pdfuaTitle: 'PDF/UA identifier',
  pdfuaLooked: 'the pdfuaid:part entry in the XMP metadata.',
  pdfuaPass: (part: string) =>
    `The file claims PDF/UA-${part}. The claim is not verified by this check.`,
  pdfuaMissing: 'The file does not claim PDF/UA conformance.',
  pdfuaUnreadable:
    'The file is encrypted, so its XMP metadata, where the identifier would be, cannot be read.',
  pdfuaWhy:
    'The identifier tells software the file is meant to meet PDF/UA. It is required for a conforming file, but it is only a claim.',
  pdfuaFix:
    'Add the identifier only once the document has been checked in full, by tools and by people.',

  // Encryption
  encryptionTitle: 'Encryption and assistive technology',
  encryptionLooked: 'the encryption dictionary and its permission flags.',
  encryptionNone: 'The file is not encrypted.',
  encryptionAllowed: 'The file is encrypted, but its permissions allow assistive technology.',
  encryptionBlocked:
    'The file is encrypted, and its permissions forbid extracting content for accessibility.',
  encryptionBlockedOld:
    'The file uses an old form of encryption that forbids copying, which also blocks screen readers.',
  encryptionUnknown: 'The file is encrypted in a way whose permissions cannot be read.',
  encryptionWhy:
    'A screen reader has to extract the text to read it. A viewer that respects the permissions will refuse.',
  encryptionFix:
    'Remove the encryption, or save the file again with “enable text access for screen readers” allowed.',
});
