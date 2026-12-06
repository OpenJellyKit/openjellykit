import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'ndjson-converter',
  category: 'data',
  title: 'NDJSON and JSON Array Converter',
  description:
    'Convert newline-delimited JSON to a JSON array and back, checking every line and naming any that is invalid.',
  intro:
    'Logs, data exports and streaming APIs often write one JSON value per line, a format known as NDJSON or JSON Lines. Many tools want a single JSON array instead, and some want the reverse. Paste either one and convert it; the swap button changes direction.\n\nEvery line is checked on its own, so a broken record is reported by its line number instead of failing the whole file without saying where. You can stop at the first bad line or leave bad lines out and get a note listing them.',
  keywords: [
    'jsonl',
    'json lines',
    'newline delimited json',
    'ldjson',
    'json array',
    'log file',
    'jsonl to json',
    'json to jsonl',
    'bigquery export',
    'validate lines',
  ],
  related: [
    'code/json-formatter',
    'data/json-validator',
    'data/csv-json-converter',
    'data/json5-to-json',
    'data/json-to-csv',
  ],
  howItWorks: [
    'Blank lines are skipped and each remaining line is parsed as strict JSON. A line that fails is reported with its line number and the column of the problem.',
    'With "One item per line", the array is built from the lines exactly as they were written, so numbers too long for JavaScript keep every digit. The indented and minified layouts rebuild each value.',
    'Converting an array to NDJSON writes each item compactly on its own line. Text that is already NDJSON is checked line by line and written back compactly.',
    'Repeated keys inside an object are valid JSON but usually a mistake, so their number is reported.',
  ],
  faq: [
    {
      q: 'Is JSON Lines the same as NDJSON?',
      a: 'Yes, for practical purposes. Both put one JSON value on each line, separated by line breaks; the files usually end in .jsonl or .ndjson. This tool reads either, with Unix or Windows line breaks.',
    },
    {
      q: 'Can a value span several lines?',
      a: 'No. In NDJSON every value sits on one line, so a pretty-printed object split over lines is reported as invalid. Convert it from a JSON array instead.',
    },
    {
      q: 'Is there a size limit?',
      a: 'The input can be up to 10 MB, and each value may be nested up to 500 levels deep.',
    },
  ],
  accepts: {
    kinds: ['application/x-ndjson', 'application/json'],
    maxFiles: 1,
    action: 'Convert NDJSON',
    intent: 'convert',
    relevance: 85,
    bestFor: ['application/x-ndjson'],
    text: ['json'],
  },
  produces: { kinds: ['application/json', 'application/x-ndjson'] },
  limits: { maxTextBytes: 10 * 1024 * 1024 },
});
