import { pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

const NAMES = { comma: 'comma', semicolon: 'semicolon', tab: 'tab', pipe: 'pipe' } as const;
type Name = keyof typeof NAMES;

export const s = defineStrings('data/csv-delimiter-converter', {
  from: 'From',
  to: 'To',
  detect: 'Detect automatically',
  comma: 'Comma ,',
  semicolon: 'Semicolon ;',
  tab: 'Tab',
  pipe: 'Pipe |',
  quoteAll: 'Quote every field',
  quoteAllHelp: 'Off: only fields that contain the delimiter, a quote or a line break are quoted.',
  lineEnding: 'Line endings',
  lf: 'LF (Unix, macOS)',
  crlf: 'CRLF (Windows)',
  inputLabel: 'Input',
  inputPlaceholder: 'Paste delimited data here, or drop a CSV or TSV file',
  outputLabel: 'Result',
  noRows: 'There are no rows to convert: the input has only blank lines.',
  unclosedQuote:
    'A quoted field is never closed, so the rest of the data would end up in one cell.',
  unclosedDetail: (line: number, column: number) =>
    `The quote opens on line ${line}, column ${column}. Add the closing quote and try again.`,
  converted: (rows: number, from: Name, to: Name) =>
    `${pluralize(rows, 'row')} converted from ${NAMES[from]}-separated to ${NAMES[to]}-separated.`,
  unchanged: (rows: number, name: Name) =>
    `${pluralize(rows, 'row')} rewritten; the input was already ${NAMES[name]}-separated.`,
  quoteFaults: (summary: string, count: number, line: number) =>
    `${summary} ${pluralize(count, 'misplaced quote')} kept as ordinary ${count === 1 ? 'character' : 'characters'}; the first is on line ${line}.`,
  sample:
    'Datum;Artikel;Menge;Preis\n2026-03-01;"Kaffee; gemahlen";2;8,49\n2026-03-02;Tee "Earl Grey";1;4,20\n2026-03-04;"Zucker, weiß";3;1,15',
});
