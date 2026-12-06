import {
  isJsonArray,
  isJsonObject,
  JsonNumber,
  jsonType,
  parseJson,
  stringifyJson,
  type JsonObject,
  type JsonValue,
} from '@/engines/json-tree';
import { ToolError } from '@/lib/errors';
import { code } from '@/lib/strings';
import type { Options } from './options';
import { s } from './strings';

export type Dialect = Options['dialect'];

/** What a column holds, from the narrowest to the widest. */
type ColumnKind = 'integer' | 'bigint' | 'numeric' | 'decimal' | 'boolean' | 'json' | 'text';

const TYPES: Record<Dialect, Record<ColumnKind, string>> = {
  generic: {
    integer: code`INTEGER`,
    bigint: code`BIGINT`,
    numeric: code`NUMERIC`,
    decimal: code`DOUBLE PRECISION`,
    boolean: code`BOOLEAN`,
    json: code`TEXT`,
    text: code`TEXT`,
  },
  postgres: {
    integer: code`INTEGER`,
    bigint: code`BIGINT`,
    numeric: code`NUMERIC`,
    decimal: code`DOUBLE PRECISION`,
    boolean: code`BOOLEAN`,
    json: code`JSONB`,
    text: code`TEXT`,
  },
  mysql: {
    integer: code`INT`,
    bigint: code`BIGINT`,
    numeric: code`DECIMAL(65, 0)`,
    decimal: code`DOUBLE`,
    boolean: code`BOOLEAN`,
    json: code`JSON`,
    text: code`TEXT`,
  },
  sqlite: {
    integer: code`INTEGER`,
    bigint: code`INTEGER`,
    numeric: code`NUMERIC`,
    decimal: code`REAL`,
    boolean: code`INTEGER`,
    json: code`TEXT`,
    text: code`TEXT`,
  },
  sqlserver: {
    integer: code`INT`,
    bigint: code`BIGINT`,
    numeric: code`DECIMAL(38, 0)`,
    decimal: code`FLOAT`,
    boolean: code`BIT`,
    json: code`NVARCHAR(MAX)`,
    text: code`NVARCHAR(MAX)`,
  },
};

const INT32 = 2n ** 31n;
const INT64 = 2n ** 63n;

/** Quotes an identifier so that any name, including reserved words and Unicode, is safe. */
export function quoteIdentifier(name: string, dialect: Dialect): string {
  if (dialect === 'mysql') return `\`${name.replaceAll('`', '``')}\``;
  if (dialect === 'sqlserver') return `[${name.replaceAll(']', ']]')}]`;
  return `"${name.replaceAll('"', '""')}"`;
}

/** A string literal. MySQL also treats a backslash as an escape, so it is doubled there. */
export function quoteString(text: string, dialect: Dialect): string {
  let body = text.replaceAll("'", "''");
  if (dialect === 'mysql') body = body.replaceAll('\\', '\\\\').replaceAll('\0', '\\0');
  return dialect === 'sqlserver' ? `N'${body}'` : `'${body}'`;
}

function kindOf(value: JsonValue): ColumnKind | null {
  if (value === null) return null;
  if (typeof value === 'boolean') return 'boolean';
  if (typeof value === 'string') return 'text';
  if (value instanceof JsonNumber) {
    if (!/^-?\d+$/.test(value.raw)) return 'decimal';
    const n = BigInt(value.raw);
    if (n >= -INT32 && n < INT32) return 'integer';
    return n >= -INT64 && n < INT64 ? 'bigint' : 'numeric';
  }
  return 'json';
}

const NUMERIC: ColumnKind[] = ['integer', 'bigint', 'numeric', 'decimal'];

function widen(a: ColumnKind | undefined, b: ColumnKind): ColumnKind {
  if (a === undefined || a === b) return b;
  if (NUMERIC.includes(a) && NUMERIC.includes(b)) {
    return NUMERIC[Math.max(NUMERIC.indexOf(a), NUMERIC.indexOf(b))] as ColumnKind;
  }
  return 'text';
}

function literal(value: JsonValue | undefined, kind: ColumnKind, dialect: Dialect): string {
  if (value === undefined || value === null) return code`NULL`;
  if (kind === 'text' || kind === 'json') {
    if (typeof value === 'string') return quoteString(value, dialect);
    if (value instanceof JsonNumber) return quoteString(value.raw, dialect);
    return quoteString(stringifyJson(value), dialect);
  }
  if (typeof value === 'boolean') {
    if (dialect === 'sqlite' || dialect === 'sqlserver') return value ? '1' : '0';
    return value ? code`TRUE` : code`FALSE`;
  }
  return (value as JsonNumber).raw;
}

function describeType(value: JsonValue): string {
  const type = jsonType(value);
  if (type === 'array') return s.typeArray;
  if (type === 'string') return s.typeString;
  if (type === 'number') return s.typeNumber;
  if (type === 'boolean') return s.typeBoolean;
  return s.typeNull;
}

export type SqlResult = { output: string; rows: number; columns: number; statements: number };

export function jsonToSql(value: JsonValue, options: Options): SqlResult {
  const parts = options.table.trim().split('.');
  if (!options.table.trim()) throw new ToolError(s.noTable);
  if (parts.some((part) => part.trim() === '')) throw new ToolError(s.badTable);
  const table = parts.map((part) => quoteIdentifier(part.trim(), options.dialect)).join('.');

  let rows: JsonObject[];
  if (isJsonObject(value)) rows = [value];
  else if (isJsonArray(value)) {
    if (value.length === 0) throw new ToolError(s.emptyArray);
    rows = value.map((item, index) => {
      if (!isJsonObject(item)) throw new ToolError(s.notAnObject(index + 1, describeType(item)));
      return item;
    });
  } else {
    throw new ToolError(s.notRows, { detail: s.notRowsDetail(describeType(value)) });
  }

  const kinds = new Map<string, ColumnKind | undefined>();
  rows.forEach((row, index) => {
    for (const [key, item] of row) {
      if (key === '') throw new ToolError(s.emptyKey(index + 1));
      const kind = kindOf(item);
      const known = kinds.get(key);
      kinds.set(key, kind === null ? known : widen(known, kind));
    }
  });
  if (kinds.size === 0) throw new ToolError(s.noColumns);

  const columns = [...kinds].map(([name, kind]) => ({ name, kind: kind ?? 'text' }));
  const columnList = columns.map((column) => quoteIdentifier(column.name, options.dialect));
  const lines: string[] = [];
  if (options.createTable) {
    const definitions = columns.map(
      (column, index) => `  ${columnList[index]} ${TYPES[options.dialect][column.kind]}`,
    );
    lines.push(code`CREATE TABLE ${table} (\n${definitions.join(',\n')}\n);`, '');
  }
  const head = code`INSERT INTO ${table} (${columnList.join(', ')}) VALUES`;
  const tuples = rows.map(
    (row) =>
      `(${columns.map((column) => literal(row.get(column.name), column.kind, options.dialect)).join(', ')})`,
  );
  const size = Number(options.batch);
  let statements = 0;
  for (let start = 0; start < tuples.length; start += size) {
    const batch = tuples.slice(start, start + size);
    statements++;
    lines.push(
      batch.length === 1 && size === 1
        ? `${head} ${batch[0]};`
        : `${head}\n  ${batch.join(',\n  ')};`,
    );
  }
  return {
    output: `${lines.join('\n')}\n`,
    rows: rows.length,
    columns: columns.length,
    statements,
  };
}

export function convert(
  input: string,
  options: Options,
): { output: string; notice: { tone: 'ok'; text: string } } {
  const result = jsonToSql(parseJson(input).value, options);
  return {
    output: result.output,
    notice: { tone: 'ok', text: s.summary(result.rows, result.columns, result.statements) },
  };
}
