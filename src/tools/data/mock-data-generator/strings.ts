import { pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

export const s = defineStrings('data/mock-data-generator', {
  template: 'Template',
  templateHelp: 'Used while the schema box is empty.',
  users: 'Users',
  orders: 'Orders',
  products: 'Products',
  addresses: 'Addresses',
  rows: 'Rows',
  format: 'Format',
  json: 'JSON',
  csv: 'CSV',
  sql: 'SQL',
  typescript: 'TypeScript',
  name: 'Table or type name',
  seed: 'Seed',
  seedHelp: 'The same seed and schema always give the same data. Change it for a new set.',
  inputLabel: 'Schema',
  inputPlaceholder:
    'Leave empty to use the template, or write one field per line, for example:\nname: fullName\nage: integer(18, 90)\nplan: oneOf(free, pro)\nnickname: firstName?',
  outputLabel: 'Data',
  generated: (rows: number, columns: number) =>
    `${pluralize(rows, 'row')} of ${pluralize(columns, 'field')} generated.`,
  generatedFromTemplate: (rows: number, columns: number, template: string) =>
    `${pluralize(rows, 'row')} of ${pluralize(columns, 'field')} generated from the ${template} template.`,
  badRows: (max: number) => `Choose between 1 and ${max.toLocaleString('en')} rows.`,
  needsName: 'Give the table or type a name.',
  noColumns: 'The schema has no fields. Write one per line, like name: fullName.',
  tooManyColumns: (max: number) => `A schema can have at most ${max} fields.`,
  emptyName: 'Every field needs a name before its colon.',
  duplicateName: (name: string) => `The field name “${name}” is used twice.`,
  badLine: (line: number) => `Line ${line} is not a field. Write it as name: type.`,
  lineHelp:
    'For example email: email, or price: price(5, 80), or note: sentence? for a value that is sometimes empty.',
  badJsonSchema:
    'A JSON schema here must be an object of field names to types, like {"name": "fullName"}.',
  unknownType: (type: string, line: number) =>
    `Line ${line}: “${type}” is not a type this tool knows.`,
  knownTypes: (list: string) => `Types: ${list}.`,
  noArguments: (line: number) => `Line ${line}: this type takes nothing in parentheses.`,
  needsRange: (line: number) => `Line ${line}: give a range as two numbers, like (1, 100).`,
  wholeNumbers: (line: number) => `Line ${line}: an integer range needs whole numbers.`,
  minAboveMax: (line: number) =>
    `Line ${line}: the first value of the range is larger than the second.`,
  badNumber: (text: string, line: number) => `Line ${line}: “${text}” is not a usable number.`,
  badPlaces: (line: number) => `Line ${line}: decimal places must be a whole number from 0 to 6.`,
  needsDates: (line: number) => `Line ${line}: give two dates, like (2020-01-01, 2025-12-31).`,
  badDate: (text: string, line: number) =>
    `Line ${line}: “${text}” is not a date written as YYYY-MM-DD.`,
  needsPercent: (line: number) =>
    `Line ${line}: boolean takes one percentage from 0 to 100, the share of true values.`,
  needsChoices: (line: number) =>
    `Line ${line}: oneOf needs at least one choice, like oneOf(red, green).`,
  needsCount: (line: number) => `Line ${line}: words takes one whole number from 1 to 50.`,
  sample: `# One field per line: name: type(arguments)
# A ? at the end makes the value empty about one time in five.
ticket: id
reference: uuid
reporter: fullName
email: email
team: oneOf(billing, mobile, platform, web)
priority: oneOf(low, normal, high, urgent)
summary: sentence
estimate: decimal(0.5, 16, 1)
opened: datetime(2025-01-01, 2025-06-30)
closed: date(2025-01-01, 2025-12-31)?
reopened: boolean(10)`,
});
