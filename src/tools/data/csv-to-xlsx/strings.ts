import { defineStrings } from '@/lib/strings';

export const s = defineStrings('data/csv-to-xlsx', {
  layout: 'Several files',
  oneWorkbook: 'One workbook, a sheet each',
  separate: 'A workbook each',
  delimiter: 'Delimiter',
  auto: 'Detect',
  comma: 'Comma',
  semicolon: 'Semicolon',
  tab: 'Tab',
  pipe: 'Pipe',
  types: 'Cell types',
  detect: 'Numbers as numbers',
  text: 'Everything as text',
  typesHelp:
    'Values with leading zeros, more than 15 digits or a plus sign stay text either way, so codes and IDs keep every digit.',
  action: 'Convert to Excel',
  dropTitle: 'Drop CSV or TSV files here',
  dropHint: 'Several files become the sheets of one workbook.',
  working: 'Building the workbook',
});
