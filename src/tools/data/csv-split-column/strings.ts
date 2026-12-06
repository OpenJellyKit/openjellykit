import { pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

export const s = defineStrings('data/csv-split-column', {
  column: 'Column to split',
  columnHelp: 'Its name, or its position such as #2.',
  mode: 'Split by',
  modeSeparator: 'Separator',
  modeWidths: 'Fixed widths',
  separator: 'Separator',
  separatorHelp: 'Matched exactly. Type \\t for a tab.',
  maxParts: 'At most this many parts',
  maxPartsHelp: '0 for no limit. The last part keeps the rest of the text.',
  widths: 'Widths',
  widthsHelp:
    'Characters per part, separated by commas. Anything left over gets a column of its own.',
  names: 'New column names',
  namesHelp: 'Optional, separated by commas. Others are numbered.',
  trim: 'Trim spaces around parts',
  keep: 'Keep the original column',
  delimiter: 'Delimiter',
  delimiterAuto: 'Detect automatically',
  delimiterComma: 'Comma ,',
  delimiterSemicolon: 'Semicolon ;',
  delimiterTab: 'Tab',
  delimiterPipe: 'Pipe |',
  header: 'First row is a header',
  inputLabel: 'CSV',
  inputPlaceholder: 'Paste CSV here, or drop a file',
  resultLabel: 'Result',
  sample:
    'full_name,email,joined\n' +
    'Avery Okafor,avery@example.com,2025-11-03\n' +
    'Mei Tanaka,mei@example.org,2026-01-17\n' +
    'Lars Erik Berg,lars@example.net,2026-02-09\n' +
    'Zoë Martín,zoe@example.com,2026-03-21',
  noSeparator: 'Enter a separator to split on.',
  noWidths: 'Enter at least one width, such as 3, 4.',
  badWidth: (text: string) => `“${text}” is not a width. Use whole numbers from 1 to 10000.`,
  tooManyParts: (parts: number, limit: number) =>
    `That split makes ${parts} columns; this tool makes at most ${limit}. Check the separator, or set a maximum number of parts.`,
  split: (rows: number, parts: number) =>
    `${pluralize(rows, 'row')} split into ${pluralize(parts, 'column')}.`,
});
