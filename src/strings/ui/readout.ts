import { pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

/** The words of the structured result in src/ui/Readout.tsx. */
export const s = defineStrings('ui/readout', {
  copyNamed: (what: string) => `Copy ${what}`,
  copyStat: (label: string, value: string) => `Copy ${label}, ${value}`,
  copyThis: 'Copy this figure',
  copiedValue: (value: string) => `Copied ${value}`,
  copyTable: 'Copy table',
  copyTableNamed: (title: string) => `Copy table: ${title}`,
  saveCsv: 'Save CSV',
  saveCsvNamed: (title: string) => `Save CSV: ${title}`,
  tableCopied: (rows: number) =>
    `Table copied: ${pluralize(rows, 'row')}, ready to paste into a spreadsheet`,
  output: 'Output',
  copyOutput: 'Copy output',
  table: 'Table',
  highlightedText: 'Highlighted text',
});
