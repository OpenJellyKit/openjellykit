import { pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

export const s = defineStrings('data/toml-json-converter', {
  direction: 'Convert',
  tomlToJson: 'TOML to JSON',
  jsonToToml: 'JSON to TOML',
  indent: 'JSON indent',
  twoSpaces: '2 spaces',
  fourSpaces: '4 spaces',
  minified: 'Minified',
  inputLabel: 'Input',
  inputPlaceholder: 'Paste TOML or JSON, or open a .toml or .json file.',
  outputLabel: 'Result',
  invalidToml: 'That is not valid TOML.',
  tomlProblem: (line: number, column: number, reason: string) =>
    `Line ${line}, column ${column}: ${reason}.`,
  invalidJson: 'That is not valid JSON.',
  jsonPosition: (line: number, column: number) => `Line ${line}, column ${column}.`,
  notATable: 'A TOML document is a table of keys, so the JSON must be an object at the top level.',
  notATableDetail: 'Wrap a list or a value in an object, such as {"items": [...]}.',
  cannotWrite: 'This JSON cannot be written as TOML.',
  tooDeep: 'The data is nested more than 1,000 levels deep, too deep to convert.',
  toJsonSummary: (keys: number) => `Converted ${pluralize(keys, 'key')} to JSON.`,
  toTomlSummary: (keys: number) => `Converted ${pluralize(keys, 'key')} to TOML.`,
  nonFinite: (count: number) =>
    `${pluralize(count, 'value')} (nan or inf) ${count === 1 ? 'has' : 'have'} no JSON number and ${count === 1 ? 'was' : 'were'} written as text.`,
  datesAsText: (count: number) =>
    `${pluralize(count, 'date or time', 'dates and times')} ${count === 1 ? 'was' : 'were'} written as ISO 8601 text, as JSON has no date type.`,
  nullsDropped: (count: number) =>
    `${pluralize(count, 'null value')} ${count === 1 ? 'was' : 'were'} left out, as TOML has no null.`,
  unsafeNumbers: (count: number) =>
    `${pluralize(count, 'number has', 'numbers have')} more digits than JavaScript keeps exactly, so the last digits may differ. Quote long numbers to keep them exact.`,
  commentsLost: 'Comments are not carried over: JSON has no comments.',
  sample: `# Settings for a small web service
title = "Bücherei catalogue"
version = "2.4.1"
debug = false

[server]
host = "127.0.0.1"
port = 8080
timeout_seconds = 2.5
allowed_origins = ["https://example.com", "https://staging.example.com"]

[database]
url = "postgres://localhost/books"
pool_size = 12
started = 2026-03-14T09:30:00Z

[[workers]]
name = "indexer"
threads = 4

[[workers]]
name = "mailer"
threads = 1
`,
});
