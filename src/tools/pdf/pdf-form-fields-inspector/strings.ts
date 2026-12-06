import { formatNumber, pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

export const s = defineStrings('pdf/pdf-form-fields-inspector', {
  dropTitle: 'Drop a PDF form here',
  dropHint: 'Every field is listed below, ready to download as JSON or CSV.',
  reading: 'Reading the form',
  emptyTitle: 'No PDF open yet',
  emptyText:
    'Open a PDF with fillable fields to see each field’s name, type, value, default, flags and page.',
  resultTitle: 'Form fields',
  downloadJson: 'Download JSON',
  downloadCsv: 'Download CSV',
  fileFacts: (name: string, pages: number) => `${name}, ${pluralize(pages, 'page')}`,
  summary: (fields: number, required: number) =>
    required > 0
      ? `${pluralize(fields, 'form field')}, ${formatNumber(required, 0)} required.`
      : `${pluralize(fields, 'form field')}.`,
  noFields: 'This PDF has no fillable form fields.',
  noFieldsHelp:
    'Lines and boxes printed on a page are not fields. A form made in a design program often needs its fields added before it can be filled in.',
  xfaOnly:
    'This PDF holds an XFA form, which this tool cannot read. It has no standard form fields to list.',
  xfa: 'This form also carries an XFA copy. Readers that prefer XFA may show it instead of the fields listed here.',
  needAppearances:
    'The form asks readers to draw its fields themselves, so how they look may differ between readers.',
  truncated: (shown: number) =>
    `The form has more fields than this tool lists; the first ${formatNumber(shown, 0)} are shown.`,
  kindTotals: 'By type',
  columnName: 'Name',
  columnType: 'Type',
  columnValue: 'Value',
  columnDefault: 'Default',
  columnFlags: 'Flags',
  columnPages: 'Page',
  kindText: 'Text',
  kindCheckbox: 'Checkbox',
  kindRadio: 'Radio group',
  kindDropdown: 'Dropdown',
  kindList: 'List box',
  kindButton: 'Button',
  kindSignature: 'Signature',
  checked: 'Checked',
  unchecked: 'Not checked',
  empty: 'Empty',
  none: '–',
  flagReadOnly: 'Read-only',
  flagRequired: 'Required',
  flagNoExport: 'Not exported',
  flagMultiline: 'Multiline',
  flagPassword: 'Password',
  flagFileSelect: 'File select',
  flagDoNotSpellCheck: 'No spell check',
  flagDoNotScroll: 'No scrolling',
  flagComb: 'Comb',
  flagRichText: 'Rich text',
  flagNoToggleToOff: 'Always one on',
  flagRadiosInUnison: 'Radios in unison',
  flagEditable: 'Editable',
  flagSort: 'Sorted',
  flagMultiSelect: 'Multiple choice',
  flagCommitOnSelChange: 'Commit on change',
  maxLength: (count: number) => `Max ${formatNumber(count, 0)} characters`,
  noPage: 'None',
});
