import { pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

export const s = defineStrings('data/ndjson-converter', {
  to: 'Convert to',
  json: 'JSON array',
  ndjson: 'NDJSON',
  layout: 'Array layout',
  lines: 'One item per line',
  twoSpaces: 'Indent 2',
  fourSpaces: 'Indent 4',
  minify: 'Minify',
  layoutHelp: 'One item per line keeps each line exactly as written, numbers and spacing included.',
  invalid: 'Invalid lines',
  stop: 'Stop with an error',
  skip: 'Leave them out',
  inputLabel: 'NDJSON or JSON',
  inputPlaceholder:
    'Paste newline-delimited JSON (one value per line), or a JSON array to split into lines',
  outputLabel: 'Result',
  badLine: (line: number, column: number) =>
    `Line ${line} is not valid JSON: the problem is at column ${column}.`,
  moreBad: (count: number) => `${pluralize(count, 'line')} in all are not valid JSON.`,
  tooDeepLine: (line: number, limit: number) =>
    `Line ${line} is nested more than ${limit} levels deep, which is too deep to convert.`,
  tooDeep: (limit: number) =>
    `The JSON is nested more than ${limit} levels deep, which is too deep to convert.`,
  notJsonAt: (line: number, column: number) =>
    `This is neither a JSON array nor NDJSON: line ${line}, column ${column} is not valid JSON.`,
  notArray:
    'To split JSON into lines it must be an array. This JSON is a single value; wrap it in [ ] to make it one line.',
  noValues: 'There are no JSON values here: every line is blank.',
  noValidLines: 'None of the lines is valid JSON, so there is nothing to convert.',
  toArray: (count: number) => `${pluralize(count, 'line')} collected into a JSON array.`,
  toLines: (count: number) => `${pluralize(count, 'item')} written as NDJSON, one per line.`,
  revalidated: (count: number) =>
    `${pluralize(count, 'line')} checked and written back as compact NDJSON.`,
  skipped: (count: number, lines: string) =>
    `${pluralize(count, 'invalid line')} left out (${count === 1 ? 'line' : 'lines'} ${lines}).`,
  unsafe: (count: number) =>
    `${pluralize(count, 'integer')} beyond 2^53 ${count === 1 ? 'was' : 'were'} rounded. Choose “One item per line” to keep every digit.`,
  duplicateKeys: (count: number) =>
    `${pluralize(count, 'repeated key')} found; in each object the last value is the one kept.`,
  sample: `{"id": 1, "event": "signup", "user": "zoë", "at": "2026-11-30T09:12:00Z"}
{"id": 2, "event": "login", "user": "zoë", "at": "2026-11-30T09:15:42Z"}
{"id": 3, "event": "purchase", "user": "李明", "amount": 12.5, "items": ["tea", "cake"]}

{"id": 4, "event": "logout", "user": "zoë", "at": "2026-11-30T10:01:07Z"}
`,
});
