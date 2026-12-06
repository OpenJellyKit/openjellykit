import { defineStrings } from '@/lib/strings';

export const s = defineStrings('text/markdown-formatter', {
  headings: 'Headings',
  headingsAtx: '# style',
  headingsKeep: 'As written',
  headingsHelp: 'Underlined (=== and ---) headings become # headings.',
  wrap: 'Line wrapping',
  wrapKeep: 'Keep',
  wrapAlways: 'Wrap',
  wrapNever: 'Unwrap',
  width: 'Wrap at',
  columns: 'columns',
  inputLabel: 'Markdown',
  inputPlaceholder: 'Paste or type Markdown to tidy',
  outputLabel: 'Formatted',
  couldNotFormat: 'This Markdown could not be formatted.',
  unchanged: 'The Markdown was already tidy. Nothing changed.',
  sample:
    'Release notes\n=============\n\nWhat changed\n------------\n* Faster *search* across __all__ projects\n+ New export button\n\n\n\n1) Install the update\n1) Restart the app\n\n| Setting | Default | Notes |\n|:-|-:|-|\n| Theme | Auto | Follows the system |\n| Page size | 50 | Up to 500 |\n\n> **Note:** older exports still open.\n',
});
