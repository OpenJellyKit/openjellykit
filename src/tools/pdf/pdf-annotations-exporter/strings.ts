import { pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

export const s = defineStrings('pdf/pdf-annotations-exporter', {
  format: 'Export as',
  markdown: 'Markdown',
  csv: 'CSV',
  action: 'Export annotations',
  dropTitle: 'Drop PDFs here',
  dropHint: 'Each PDF gets its own file of highlights, comments and notes.',
  loadingEngine: 'Loading the PDF reader',
  pageOf: (page: number, total: number) => `Reading page ${page} of ${total}`,
  pageCount: (count: number) => pluralize(count, 'page'),
  noAnnotations: (name: string) => `${name} has no highlights, comments or notes.`,
  noAnnotationsDetail:
    'Links and form fields are not exported. Some programs flatten comments into the page when they save, after which they are ordinary page content.',

  highlight: 'Highlight',
  underline: 'Underline',
  strikeOut: 'Strikethrough',
  squiggly: 'Squiggly underline',
  note: 'Note',
  textBox: 'Text box',
  caret: 'Insertion mark',
  rectangle: 'Rectangle',
  ellipse: 'Ellipse',
  line: 'Line',
  polygon: 'Polygon',
  polyline: 'Polyline',
  drawing: 'Drawing',
  stamp: 'Stamp',
  attachment: 'Attachment',
  redaction: 'Redaction mark',
  sound: 'Sound',
  reply: 'Reply',

  heading: (name: string) => `Annotations in ${name}`,
  summaryLine: (count: number, pages: number) =>
    `${pluralize(count, 'annotation')} on ${pluralize(pages, 'page')}.`,
  pageHeading: (page: number) => `Page ${page}`,
  byline: (author: string) => `by ${author}`,

  csvPage: 'Page',
  csvType: 'Type',
  csvAuthor: 'Author',
  csvDate: 'Date',
  csvHighlighted: 'Highlighted text',
  csvComment: 'Comment',
  csvReplyTo: 'Reply to',
  suffix: 'annotations',
});
