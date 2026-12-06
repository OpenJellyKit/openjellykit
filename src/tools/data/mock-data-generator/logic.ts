import { jsonToCsv } from '@/engines/csv';
import { ToolError } from '@/lib/errors';
import { code } from '@/lib/strings';
import type { Options } from './options';
import {
  generateRows,
  parseSchema,
  seeded,
  type Column,
  type Value,
  type ValueKind,
} from './schema';
import { s } from './strings';

export { parseSchema, generateRows, seeded, TYPE_NAMES } from './schema';

export const MAX_ROWS = 10_000;

export const TEMPLATES: Record<Options['template'], string> = {
  users: code`id: id
firstName: firstName
lastName: lastName
email: email
username: username
phone: phone?
birthDate: date(1950-01-01, 2006-12-31)
active: boolean(80)
createdAt: datetime(2022-01-01, 2025-12-31)`,
  orders: code`orderId: id
customer: fullName
email: email
product: product
quantity: integer(1, 5)
unitPrice: price(3, 250)
currency: oneOf(EUR, USD, GBP)
status: oneOf(pending, paid, shipped, delivered, refunded)
orderedAt: datetime(2024-01-01, 2025-12-31)`,
  products: code`sku: sku
name: product
category: oneOf(kitchen, outdoor, office, apparel, audio)
price: price(2, 900)
stock: integer(0, 500)
rating: decimal(1, 5, 1)
available: boolean(85)`,
  addresses: code`id: id
name: fullName
company: company?
street: street
city: city
postcode: postcode
country: country
countryCode: countryCode`,
};

function identifier(text: string): string {
  const cleaned = text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^A-Za-z0-9_$]+/g, '_');
  return /^[0-9]/.test(cleaned) ? `_${cleaned}` : cleaned || '_';
}

function pascal(text: string): string {
  return identifier(text)
    .split(/[_$]+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join('');
}

function toRecords(columns: Column[], rows: Value[][]): Record<string, Value>[] {
  return rows.map((row) => {
    const record = Object.create(null) as Record<string, Value>;
    columns.forEach((col, index) => {
      Object.defineProperty(record, col.name, {
        value: row[index] ?? null,
        enumerable: true,
        writable: true,
        configurable: true,
      });
    });
    return record;
  });
}

const SQL_TYPES: Record<ValueKind, string> = {
  integer: 'INTEGER',
  decimal: 'NUMERIC',
  boolean: 'BOOLEAN',
  text: 'TEXT',
  date: 'DATE',
  datetime: 'TIMESTAMP',
};

const quoteSqlName = (name: string) => `"${name.replace(/"/g, '""')}"`;

function sqlValue(value: Value): string {
  if (value === null) return 'NULL';
  if (typeof value === 'boolean') return value ? 'TRUE' : 'FALSE';
  if (typeof value === 'number') return String(value);
  return `'${value.replace(/'/g, "''")}'`;
}

export function toSql(table: string, columns: Column[], rows: Value[][]): string {
  const name = quoteSqlName(table);
  const definitions = columns.map(
    (col) => `  ${quoteSqlName(col.name)} ${SQL_TYPES[col.kind]}${col.optional ? '' : ' NOT NULL'}`,
  );
  const list = columns.map((col) => quoteSqlName(col.name)).join(', ');
  const inserts = rows.map(
    (row) => code`INSERT INTO ${name} (${list}) VALUES (${row.map(sqlValue).join(', ')});`,
  );
  return `${code`CREATE TABLE ${name} (`}\n${definitions.join(',\n')}\n);\n\n${inserts.join('\n')}\n`;
}

const TS_TYPES: Record<ValueKind, string> = {
  integer: code`number`,
  decimal: code`number`,
  boolean: code`boolean`,
  text: code`string`,
  date: code`string`,
  datetime: code`string`,
};

// Words a module cannot use as a const name.
const RESERVED = new Set(
  code`await break case catch class const continue debugger default delete do else enum export extends false finally for function if implements import in instanceof interface let new null package private protected public return static super switch this throw true try typeof var void while with yield`.split(
    ' ',
  ),
);

const tsKey = (name: string) =>
  /^[A-Za-z_$][A-Za-z0-9_$]*$/.test(name) ? name : JSON.stringify(name);

export function toTypeScript(table: string, columns: Column[], rows: Value[][]): string {
  const pascalName = pascal(table) || code`Row`;
  const typeName = /^[0-9]/.test(pascalName) ? `_${pascalName}` : pascalName;
  const lowered = identifier(table).replace(/^[A-Z]/, (first) => first.toLowerCase());
  const constName = RESERVED.has(lowered) ? `${lowered}_` : lowered;
  const fieldsText = columns
    .map((col) => `  ${tsKey(col.name)}: ${TS_TYPES[col.kind]}${col.optional ? ' | null' : ''};`)
    .join('\n');
  const rowText = rows
    .map(
      (row) =>
        `  { ${columns.map((col, index) => `${tsKey(col.name)}: ${JSON.stringify(row[index] ?? null)}`).join(', ')} },`,
    )
    .join('\n');
  return `${code`export type ${typeName} = {`}\n${fieldsText}\n};\n\n${code`export const ${constName}: ${typeName}[] = [`}\n${rowText}\n];\n`;
}

export type MockResult = { output: string; summary: string };

export async function generateMock(schemaText: string, options: Options): Promise<MockResult> {
  const fromTemplate = schemaText.trim() === '';
  const columns = parseSchema(fromTemplate ? TEMPLATES[options.template] : schemaText);
  const count = options.rows;
  if (!Number.isInteger(count) || count < 1 || count > MAX_ROWS)
    throw new ToolError(s.badRows(MAX_ROWS));
  const table = options.name.trim();
  if ((options.format === 'sql' || options.format === 'typescript') && table === '') {
    throw new ToolError(s.needsName);
  }
  const { default: words } = await import('./words.json');
  const rows = generateRows(columns, count, seeded(options.seed), words);

  let output: string;
  if (options.format === 'json') {
    output = `${JSON.stringify(toRecords(columns, rows), null, 2)}\n`;
  } else if (options.format === 'csv') {
    const result = await jsonToCsv(JSON.stringify(toRecords(columns, rows)), {
      delimiter: 'comma',
      header: true,
      escapeFormulas: true,
    });
    output = result.output.endsWith('\n') ? result.output : `${result.output}\n`;
  } else if (options.format === 'sql') {
    output = toSql(table, columns, rows);
  } else {
    output = toTypeScript(table, columns, rows);
  }

  const summary = fromTemplate
    ? s.generatedFromTemplate(
        count,
        columns.length,
        { users: s.users, orders: s.orders, products: s.products, addresses: s.addresses }[
          options.template
        ],
      )
    : s.generated(count, columns.length);
  return { output, summary };
}
