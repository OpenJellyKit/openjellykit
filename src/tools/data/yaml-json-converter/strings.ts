import { pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

export const s = defineStrings('data/yaml-json-converter', {
  to: 'Convert to',
  json: 'JSON',
  yaml: 'YAML',
  indent: 'Indent',
  twoSpaces: '2 spaces',
  fourSpaces: '4 spaces',
  yamlStyle: 'YAML style',
  clean: 'Clean block style',
  keep: 'Keep original style',
  yamlStyleHelp:
    'Keeping the style preserves quotes, flow collections like [a, b], block text and anchors.',
  sortKeys: 'Sort keys A to Z',
  inputLabel: 'YAML or JSON',
  inputPlaceholder: 'Paste YAML or JSON here, or drop a .yaml or .json file',
  outputLabel: 'Result',
  invalid: 'This is not valid YAML or JSON.',
  invalidAt: (line: number, column: number) =>
    `This is not valid YAML or JSON: the problem is on line ${line}, column ${column}.`,
  noDocuments: 'There is no data here: the text holds only comments or empty documents.',
  cycle: 'An anchor refers to itself, so the data never ends and cannot be converted.',
  tooLarge: (limit: string) =>
    `Once its aliases are expanded, this data has more than ${limit} values, which is too much to convert safely.`,
  tooDeep: (limit: number) =>
    `Once its aliases are expanded, this data is nested more than ${limit} levels deep, which is too deep to convert.`,
  converted: (documents: number, target: string) =>
    `${pluralize(documents, 'document')} converted to ${target}.`,
  multipleToArray: (documents: number) =>
    `The YAML holds ${documents} documents, so the JSON is an array with one item per document.`,
  lossyNumbers: (count: number) =>
    `${pluralize(count, 'number')} cannot be represented exactly in JSON (.nan, .inf or an integer beyond 2^53) and ${count === 1 ? 'was' : 'were'} written as null or rounded.`,
  roundedIntegers: (count: number) =>
    `${pluralize(count, 'integer')} beyond 2^53 ${count === 1 ? 'was' : 'were'} rounded. Choose “Keep original style” to keep the digits exactly.`,
  commentsDropped: 'If the input had comments, they are not carried over.',
  sample: `# Deployment settings for the reading-room service
service:
  name: reading-room
  replicas: 3
  public: true
  ports: [8080, 8443]
database:
  host: db.internal
  pool: { min: 2, max: 10 }
  password: null
features:
  - search
  - "offline: yes"
  - exports
motd: |
  Welcome back.
  Quiet hours start at 22:00.
`,
});
