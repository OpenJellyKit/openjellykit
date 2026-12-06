import { pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

export const s = defineStrings('data/json5-to-json', {
  indent: 'Indent',
  twoSpaces: '2 spaces',
  fourSpaces: '4 spaces',
  tab: 'Tab',
  minify: 'Minify',
  sortKeys: 'Sort keys A to Z',
  inputLabel: 'JSON5 or JSONC',
  inputPlaceholder:
    'Paste JSON5 or JSON with comments: unquoted keys, single quotes, trailing commas, hex numbers…',
  outputLabel: 'Strict JSON',
  invalid: 'This is not valid JSON5.',
  invalidAt: (line: number, column: number) =>
    `This is not valid JSON5: the problem is on line ${line}, column ${column}.`,
  tooDeep: (limit: number) =>
    `The data is nested more than ${limit} levels deep, which is too deep to convert safely.`,
  converted: (values: number) => `${pluralize(values, 'value')} written as strict JSON.`,
  nonFinite: (count: number) =>
    `${pluralize(count, 'number')} (Infinity or NaN) ${count === 1 ? 'has' : 'have'} no JSON form and ${count === 1 ? 'was' : 'were'} written as null.`,
  unsafe: (count: number) =>
    `${pluralize(count, 'integer')} beyond 2^53 ${count === 1 ? 'was' : 'were'} rounded to the nearest number JavaScript can hold.`,
  sample: `// Editor settings, as a JSONC or JSON5 file might hold them
{
  theme: 'dark',          // single quotes are fine
  fontSize: 14,
  lineHeight: .5e1,       // a leading dot and an exponent
  maxColumns: 0x78,       // hexadecimal
  "files.exclude": {
    "**/.git": true,
    '**/node_modules': true,
  },
  rulers: [80, 100, 120,], // trailing commas
  greeting: "Hello, \\
world",                   /* a string continued on the next line */
  delta: +1,
}
`,
});
