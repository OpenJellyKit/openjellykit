import { formatNumber, pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

export const s = defineStrings('pdf/fill-pdf-form', {
  dropTitle: 'Drop a fillable PDF here',
  dropHint: 'Its fields appear below as a form you can fill in.',
  reading: 'Reading the form',
  saving: 'Saving',
  emptyTitle: 'No PDF open yet',
  emptyText:
    'Open a PDF with fillable fields. Text boxes, checkboxes, radio buttons, dropdowns and lists become a simple form here.',
  formTitle: 'Form fields',
  fileFacts: (name: string, fields: number, pages: number) =>
    `${name}, ${pluralize(fields, 'field')} on ${pluralize(pages, 'page')}`,
  noFields: 'This PDF has no fields to fill in.',
  noFieldsHelp:
    'Lines and boxes printed on a page are not form fields. Someone has to add fields to the PDF before it can be filled in.',
  xfaOnly:
    'This PDF holds an XFA form, which this tool cannot fill. It has no standard form fields.',
  xfa: 'This form also carries an XFA copy. It is removed from the filled file, so every reader shows the values entered here.',
  truncated: (shown: number) =>
    `This form has more fields than this tool shows; only the first ${formatNumber(shown, 0)} can be filled.`,
  skipped: (count: number) =>
    `${pluralize(count, 'button or signature', 'buttons and signatures')} left as they are.`,
  required: (label: string) => `${label} (required)`,
  pageHint: (pages: string) => `Page ${pages}`,
  pageAndName: (pages: string, name: string) => `Page ${pages}, field “${name}”`,
  noPage: 'Not shown on any page',
  readOnlyHint: (where: string) => `${where}. Read-only in this form.`,
  noChoice: 'No choice',
  editableHint: (where: string, choices: string) =>
    `${where}. Type any text, or one of: ${choices}`,
  tooLong: (max: number) => `At most ${formatNumber(max, 0)} characters.`,
  flatten: 'Flatten the form',
  flattenHelp:
    'Draws the values into the pages and removes the fields, so nobody can change them. Only Western European characters can be drawn.',
  save: 'Make filled copy',
  reset: 'Undo changes',
  unchanged: 'Nothing has been changed yet.',
  requiredEmpty: (count: number) =>
    `${pluralize(count, 'required field')} still empty. The copy can be saved anyway.`,
  saved: (name: string) => `${name} is ready.`,
  download: 'Download',
  readerDrawn: (count: number) =>
    `${pluralize(count, 'field')} contain characters outside Western European text. Their values are saved, and PDF readers draw them when the file opens. Some simple viewers may show them blank.`,
  suffixFilled: '-filled',
  suffixFlattened: '-flattened',
});
