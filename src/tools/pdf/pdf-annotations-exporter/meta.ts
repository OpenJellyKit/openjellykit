import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'pdf-annotations-exporter',
  category: 'pdf',
  title: 'PDF Comments and Highlights Exporter',
  description:
    'Export the highlights, comments and sticky notes in a PDF, with the highlighted text, author and page number, to Markdown or CSV.',
  intro:
    'After a review round, the useful part of a PDF is often what people wrote on it: the passages they highlighted, the notes in the margin, the replies to each other. This tool pulls all of that out into a file you can work with, page by page in reading order, with the words under each highlight, who wrote each comment and when.\n\nChoose Markdown for notes you can paste into a document or a notes app, or CSV for a spreadsheet you can sort, filter and assign. Replies follow the comment they answer. Several PDFs can be exported at once, each to its own file.',
  keywords: [
    'export pdf comments',
    'extract highlights',
    'pdf notes to text',
    'review comments',
    'annotation summary',
    'highlighted text',
    'sticky notes',
    'markup list',
  ],
  related: [
    'pdf/pdf-to-text',
    'pdf/pdf-to-markdown',
    'pdf/pdf-structure-inspector',
    'pdf/pdf-link-extractor',
    'pdf/search-multiple-pdfs',
  ],
  flags: { heavy: true },
  howItWorks: [
    'pdf.js, loaded from this site on first use, reads every page’s annotations in your browser; the file is never uploaded.',
    'Highlights, underlines, strikethroughs, sticky notes, text boxes and insertion marks are kept, along with any drawn shape or stamp that carries a comment. Links and form fields are left out.',
    'For a highlight or underline, pdf.js finds the characters of the page text that fall under the marked area, so the export shows the words that were marked.',
    'Entries are sorted by page, then top to bottom. Dates are written as year-month-day with the time zone the file recorded.',
  ],
  faq: [
    {
      q: 'Why is the highlighted text missing for some highlights?',
      a: 'The words under a highlight can only be found when the page has a text layer. On a scanned page the highlight covers a picture, so only the comment is exported.',
    },
    {
      q: 'Why are some comments I can see in my PDF reader not exported?',
      a: 'Some programs flatten comments into the page when saving or printing to PDF. They are then drawn as ordinary page content and are no longer annotations.',
    },
    {
      q: 'Will the CSV open correctly in a spreadsheet?',
      a: 'Yes. It is standard CSV with a UTF-8 marker, so accented letters and other scripts show correctly, and a comment starting with = or + is prefixed with an apostrophe so it is never run as a formula.',
    },
    {
      q: 'Is there a size limit?',
      a: 'Each PDF can be up to 500 MB. Password-protected files need their password removed first.',
    },
  ],
  accepts: {
    kinds: ['application/pdf'],
    action: 'Export comments',
    intent: 'extract',
    relevance: 20,
    boostWhen: ['hasAnnotations'],
    demoteWhen: ['encrypted'],
  },
  produces: { kinds: ['text/markdown', 'text/csv'] },
  limits: { maxInputBytes: 500 * 1024 * 1024, warnBytes: 100 * 1024 * 1024 },
});
