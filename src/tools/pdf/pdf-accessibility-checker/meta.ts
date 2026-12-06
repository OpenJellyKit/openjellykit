import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'pdf-accessibility-checker',
  category: 'pdf',
  title: 'PDF Accessibility Checker (Quick Check)',
  description:
    'A quick check of a PDF’s tags, language, title, alternative text, tab order and fonts, with what each result means for screen-reader users.',
  intro:
    'Before you publish or send a PDF, this quick check reads the parts of it that screen readers depend on: whether it is tagged, its language and title, alternative text on figures, text and images left outside the tags, header cells in tables, heading levels, tab order, embedded fonts, bookmarks and encryption permissions. Every result is a pass, a fail or “cannot tell”, with what was read, why it matters and what to do.\n\nIt covers only a part of what the PDF/UA standard asks, and only what software can read for certain. Passing it does not make a document accessible: a person still has to judge whether the alternative text is meaningful, whether colour contrast is enough and whether the reading order makes sense. The file is read on your device and is never uploaded.',
  keywords: [
    'pdf ua',
    'tagged pdf',
    'screen reader pdf',
    'alt text pdf',
    'pdf language',
    'accessible pdf',
    'pdf tags',
    'reading order',
  ],
  related: [
    'pdf/pdf-structure-inspector',
    'pdf/pdf-font-inspector',
    'pdf/pdf-metadata-editor',
    'pdf/pdf-bookmarks-editor',
    'pdf/unlock-pdf',
    'pdf/ocr-pdf',
  ],
  flags: { heavy: true, needsWorker: true },
  howItWorks: [
    'The document catalog gives the tagged flag, the language, the viewer preference that shows the title, and the structure tree root; the document information and XMP metadata give the title and any PDF/UA claim.',
    'The structure tree is walked once, in document order, through the role map: headings and their levels, figures with and without alternative text, and tables with and without header cells. The walk is capped, so a damaged or hostile tree cannot hang the page.',
    'Each page’s content streams are read for marked content, to find text and images drawn outside both the tags and the artifacts. This says whether content is tagged; it cannot say whether the tagged order is the right reading order.',
    'Fonts come from the pages’ resources, tab order from each page’s /Tabs entry, and the encryption permissions from the encryption dictionary.',
  ],
  faq: [
    {
      q: 'If every check passes, is my PDF accessible?',
      a: 'No. This is a quick automated check of a part of PDF/UA. It cannot judge whether alternative text describes the image, whether colour contrast is sufficient, whether the reading order is logical or whether the tags say what the content really is. Those need a person, ideally one who uses a screen reader.',
    },
    {
      q: 'What does “cannot tell” mean?',
      a: 'The check could not settle it for certain: the file is encrypted, or parts of it (a page, an object) could not be read, or it is so large that the check stopped at its work limit; in a document that is not tagged there are no tables or tag types to judge; a short document may not need headings; or a language code is well-formed but unknown to your browser. Each result says which, instead of guessing.',
    },
    {
      q: 'Does it check the reading order?',
      a: 'Only the hints a file can give: whether content is linked to the structure tree, whether any text or images sit outside the tags, and whether pages with links or fields use the structure for tab order. Whether that order reads sensibly needs a person.',
    },
    {
      q: 'Can it fix the problems it finds?',
      a: 'No, it only reports. Most problems are best fixed in the source document, by exporting again with tagging, a language and a title set, then checking the new PDF.',
    },
    {
      q: 'Is there a size limit?',
      a: 'Files up to 200 MB are accepted. Very large or complex files are read up to a work limit, and the result says when a count stopped early.',
    },
  ],
  accepts: {
    kinds: ['application/pdf'],
    maxFiles: 1,
    action: 'Check accessibility',
    intent: 'inspect',
    relevance: 40,
  },
  limits: { maxInputBytes: 200 * 1024 * 1024, warnBytes: 50 * 1024 * 1024 },
});
