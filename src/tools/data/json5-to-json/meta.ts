import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'json5-to-json',
  category: 'data',
  title: 'JSON5 to JSON Converter',
  description:
    'Turn JSON5 or JSON with comments into strict JSON: comments, trailing commas and unquoted keys removed.',
  intro:
    'Configuration files such as tsconfig.json, VS Code settings and Babel configs allow comments and trailing commas, and JSON5 files go further with unquoted keys, single quotes and hexadecimal numbers. Most JSON parsers reject all of that. Paste the file here and get plain JSON that any program accepts.\n\nThe input is read by the JSON5 rules, which cover JSON with comments too. A syntax error is reported with its line and column, and numbers that strict JSON cannot hold, such as Infinity, are pointed out rather than changed in silence.',
  keywords: [
    'jsonc',
    'json with comments',
    'remove comments',
    'trailing comma',
    'tsconfig',
    'strict json',
    'unquoted keys',
    'single quotes',
    'json5 parser',
    'vscode settings',
  ],
  related: [
    'code/json-formatter',
    'data/json-validator',
    'data/yaml-json-converter',
    'data/dotenv-ini-converter',
    'data/json-minifier',
    'data/ndjson-converter',
  ],
  howItWorks: [
    'The text is parsed by the json5 library, which accepts // and /* */ comments, trailing commas, unquoted keys, single-quoted strings, strings continued over lines, hexadecimal numbers, leading or trailing decimal points and a + sign.',
    'The parsed data is written back with JSON.stringify, indented as you choose or minified, and optionally with every object’s keys sorted A to Z.',
    'Infinity and NaN, which JSON5 allows and JSON does not, are written as null, and integers beyond 2^53 lose their last digits. The result says how many there were.',
  ],
  faq: [
    {
      q: 'Are the comments kept anywhere?',
      a: 'No. Strict JSON has no comments, so they are removed. Keep the original file if you want to edit them later.',
    },
    {
      q: 'What happens to a key that appears twice?',
      a: 'The last value wins, as in JavaScript, and the earlier one is dropped without a warning. Check long files with the JSON Validator if repeated keys may matter.',
    },
    {
      q: 'Is there a size limit?',
      a: 'The input can be up to 5 MB, nested up to 500 levels deep.',
    },
  ],
  accepts: {
    kinds: ['application/json5', 'application/json'],
    maxFiles: 1,
    action: 'Convert to strict JSON',
    intent: 'convert',
    relevance: 85,
    bestFor: ['application/json5'],
    boostWhen: ['jsonWithComments'],
    text: ['json'],
  },
  produces: { kinds: ['application/json'] },
  limits: { maxTextBytes: 5 * 1024 * 1024 },
});
