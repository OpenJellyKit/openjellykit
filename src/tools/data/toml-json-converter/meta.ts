import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'toml-json-converter',
  category: 'data',
  title: 'TOML to JSON Converter',
  description:
    'Convert TOML to JSON and JSON to TOML, with the line and column of any syntax error and 64-bit integers kept exact.',
  intro:
    'Turn a Cargo.toml, a pyproject.toml, a Hugo or Netlify config or any other TOML file into JSON for a script or an API, or write JSON out as TOML that is easier to read and edit by hand. The swap button reverses the direction, and a syntax error is reported with its line, column and reason instead of a blank result.\n\nValues are read by the TOML 1.0 rules. Integers too long for a JavaScript number keep every digit, dates and times become ISO 8601 text, and anything one format can hold but the other cannot, such as nan, inf or a JSON null, is pointed out rather than changed in silence.',
  keywords: [
    'json to toml',
    'cargo toml',
    'pyproject toml',
    'config file',
    'parse toml',
    'toml syntax error',
    'toml validator',
    'convert config',
    'tom’s obvious minimal language',
    'netlify toml',
  ],
  related: [
    'data/yaml-json-converter',
    'data/dotenv-ini-converter',
    'code/json-formatter',
    'data/json-validator',
    'data/xml-to-json',
  ],
  howItWorks: [
    'TOML is parsed by the TOML 1.0 rules, so redefined keys, mixed tables and badly formed values are errors, reported with their line and column.',
    'Tables become JSON objects and arrays of tables become lists of objects. Integers beyond 2^53 are written with every digit instead of being rounded.',
    'Dates and times become ISO 8601 text in the form they were written: an offset date-time keeps its offset, a local date stays a date. nan and inf become the text "nan" and "inf".',
    'Converting JSON to TOML needs an object at the top. Null values are left out, because TOML has no null, and the result says how many.',
  ],
  faq: [
    {
      q: 'Are comments kept?',
      a: 'No. JSON has no comments, and the TOML is rebuilt from the data, so comments are lost in either direction. The result says so when the TOML had comment lines.',
    },
    {
      q: 'Why are my dates strings in the JSON?',
      a: 'JSON has no date type, so dates and times are written as ISO 8601 text such as "2026-03-14T09:30:00Z". Converting that JSON back gives TOML strings, not dates, because a string that looks like a date may really be text.',
    },
    {
      q: 'Why did my JSON fail with "must be an object"?',
      a: 'A TOML document is always a table of keys. A JSON list or a lone value has no key to sit under, so wrap it first, for example {"items": [1, 2, 3]}.',
    },
    {
      q: 'Is there a size limit?',
      a: 'The input can be up to 5 MB, nested up to 1,000 levels deep. The conversion runs on your device as you type.',
    },
  ],
  accepts: {
    kinds: ['application/toml', 'application/json'],
    maxFiles: 1,
    action: 'Convert TOML and JSON',
    intent: 'convert',
    relevance: 80,
    bestFor: ['application/toml'],
    text: ['json'],
  },
  produces: { kinds: ['application/json', 'application/toml'] },
  limits: { maxTextBytes: 5 * 1024 * 1024 },
});
