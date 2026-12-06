import { pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

export const s = defineStrings('data/dotenv-ini-converter', {
  from: 'Read as',
  to: 'Convert to',
  auto: 'Detect',
  env: '.env',
  ini: 'INI',
  json: 'JSON',
  yaml: 'YAML',
  types: 'Read numbers and true/false',
  typesHelp:
    'Off keeps every value as text, which is what programs reading .env and INI files receive.',
  inputLabel: 'Configuration',
  inputPlaceholder: 'Paste a .env file, an INI file, JSON or YAML',
  outputLabel: 'Converted',
  envBadLine: (line: number) =>
    `Line ${line} is not a setting: a .env line must look like NAME=value.`,
  envUnclosed: (line: number) => `The quoted value that starts on line ${line} is never closed.`,
  iniBadLine: (line: number) =>
    `Line ${line} is not a setting or a [section]: an INI line must look like name = value.`,
  iniBadSection: (line: number) => `The section name on line ${line} is missing its closing ].`,
  invalidJsonAt: (line: number, column: number) =>
    `This is not valid JSON: the problem is on line ${line}, column ${column}.`,
  invalidYaml: 'This is not valid YAML.',
  invalidYamlAt: (line: number, column: number) =>
    `This is not valid YAML: the problem is on line ${line}, column ${column}.`,
  notAnObject:
    'The data must be a set of named settings (an object), not a list or a single value.',
  tooDeep: (limit: number) =>
    `The data is nested more than ${limit} levels deep, which is too deep to convert.`,
  tooMany: (limit: string) =>
    `Once its aliases are expanded, this data has more than ${limit} values, which is too many for a configuration file.`,
  nothing: 'There are no settings here: only blank lines and comments.',
  converted: (count: number, from: string, to: string) =>
    `${pluralize(count, 'setting')} read from ${from} and written as ${to}.`,
  duplicates: (list: string) => `Repeated keys, where the last value wins: ${list}.`,
  duplicateAt: (key: string, lines: readonly number[]) =>
    `${key} (${lines.length === 1 ? 'line' : 'lines'} ${lines.join(', ')})`,
  mergedSections: (list: string) => `Repeated sections were merged into one: ${list}.`,
  flattened:
    'A .env file has no nesting, so nested keys were joined with underscores, such as DATABASE_HOST.',
  renamed: (list: string) =>
    `Some keys held characters a variable name cannot, and were changed: ${list}.`,
  deepSections:
    'INI has one level of sections, so deeper groups became sections named with dots, such as [server.tls].',
  commentsDropped: 'Comments are not carried over.',
  sample: `# Local development settings
APP_NAME="Reading Room"
APP_PORT=8080
DEBUG=true
export DATABASE_URL=postgres://app:secret@localhost:5432/reading
GREETING='Hello, $USER'   # single quotes keep $ as written
MOTD="Welcome back.\\nQuiet hours start at 22:00."
APP_PORT=3000
`,
});
