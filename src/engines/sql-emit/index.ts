/**
 * SQL emitter: quoting, column type inference, CREATE TABLE and batched INSERT statements for
 * PostgreSQL, MySQL, SQLite and SQL Server.
 *
 * Shared by every tool that writes SQL from tabular data (CSV to SQL, the INSERT generator, the
 * IN clause generator, JSON to SQL). It takes cells as text, exactly as they were written, and
 * never round-trips a number through a float, so long ids and money amounts keep every digit.
 */
import { ToolError } from '@/lib/errors';
import { code } from '@/lib/strings';
import { s } from './strings';

export type SqlDialect = 'postgres' | 'mysql' | 'sqlite' | 'sqlserver';

/** A value as written, or null for SQL NULL. */
export type SqlCell = string | null;

export type ColumnKind =
  'integer' | 'bigint' | 'decimal' | 'boolean' | 'date' | 'timestamp' | 'text';

export type ColumnProfile = {
  kind: ColumnKind;
  /** Total digits of a decimal; fractional-second digits are in `scale` for a timestamp. */
  precision: number;
  /** Digits after the point of a decimal, or of a timestamp's seconds. */
  scale: number;
  /** Longest value in characters (code points). */
  maxChars: number;
  /** Longest value in UTF-16 code units, which is what SQL Server's NVARCHAR counts. */
  maxUnits: number;
  /** Longest value in UTF-8 bytes. */
  maxBytes: number;
};

/** SQL Server refuses a VALUES list of more than 1000 rows. */
export const SQLSERVER_MAX_ROWS_PER_INSERT = 1000;

const INT32_MAX = 2147483647n;
const INT64_MAX = 9223372036854775807n;

const INTEGER = /^[-+]?\d+$/;
const DECIMAL = /^[-+]?\d+\.\d+$/;
const BOOLEAN = /^(?:true|false)$/i;
const DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
const TIMESTAMP = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,6}))?)?$/;

function validDate(year: number, month: number, day: number): boolean {
  if (year < 1 || month < 1 || month > 12 || day < 1) return false;
  const leap = (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
  const lengths = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  return day <= (lengths[month - 1] ?? 0);
}

/** Digits of an integer without sign or leading zeros; "007" is not a number but an id. */
function plainInteger(value: string): boolean {
  if (!INTEGER.test(value)) return false;
  const digits = value.replace(/^[-+]/, '');
  return digits === '0' || !digits.startsWith('0');
}

function plainDecimal(value: string): boolean {
  if (!DECIMAL.test(value)) return false;
  const whole = value.replace(/^[-+]/, '').split('.')[0] ?? '';
  return whole === '0' || !whole.startsWith('0');
}

function utf8Bytes(value: string): number {
  let bytes = 0;
  for (const char of value) {
    const point = char.codePointAt(0) ?? 0;
    bytes += point < 0x80 ? 1 : point < 0x800 ? 2 : point < 0x10000 ? 3 : 4;
  }
  return bytes;
}

type Shape = 'integer' | 'decimal' | 'boolean' | 'date' | 'timestamp' | 'text';

function shapeOf(value: string): Shape {
  if (plainInteger(value)) return 'integer';
  if (plainDecimal(value)) return 'decimal';
  if (BOOLEAN.test(value)) return 'boolean';
  const date = DATE.exec(value);
  if (date) return validDate(Number(date[1]), Number(date[2]), Number(date[3])) ? 'date' : 'text';
  const stamp = TIMESTAMP.exec(value);
  if (stamp) {
    const ok =
      validDate(Number(stamp[1]), Number(stamp[2]), Number(stamp[3])) &&
      Number(stamp[4]) < 24 &&
      Number(stamp[5]) < 60 &&
      Number(stamp[6] ?? '0') < 60;
    return ok ? 'timestamp' : 'text';
  }
  return 'text';
}

/**
 * The narrowest type every non-null value in a column fits. Integers widen to decimals, dates to
 * timestamps; anything else mixed becomes text. A column with no values at all is text.
 */
export function inferColumn(values: readonly SqlCell[], detectTypes = true): ColumnProfile {
  const profile: ColumnProfile = {
    kind: 'text',
    precision: 0,
    scale: 0,
    maxChars: 0,
    maxUnits: 0,
    maxBytes: 0,
  };
  let shape: Shape | null = null;
  let wholeDigits = 0;
  let largestInteger = 0n;
  for (const value of values) {
    if (value === null) continue;
    profile.maxChars = Math.max(profile.maxChars, [...value].length);
    profile.maxUnits = Math.max(profile.maxUnits, value.length);
    profile.maxBytes = Math.max(profile.maxBytes, utf8Bytes(value));
    if (!detectTypes || shape === 'text') {
      shape = 'text';
      continue;
    }
    const next = shapeOf(value);
    if (next === 'integer' || next === 'decimal') {
      const [whole = '', fraction = ''] = value.replace(/^[-+]/, '').split('.');
      wholeDigits = Math.max(wholeDigits, whole.length);
      profile.scale = Math.max(profile.scale, fraction.length);
      if (next === 'integer') {
        const magnitude = BigInt(whole);
        if (magnitude > largestInteger) largestInteger = magnitude;
      }
    }
    if (next === 'timestamp') {
      const fraction = TIMESTAMP.exec(value)?.[7] ?? '';
      profile.scale = Math.max(profile.scale, fraction.length);
    }
    if (shape === null || shape === next) shape = next;
    else if (
      (shape === 'integer' && next === 'decimal') ||
      (shape === 'decimal' && next === 'integer')
    )
      shape = 'decimal';
    else if (
      (shape === 'date' && next === 'timestamp') ||
      (shape === 'timestamp' && next === 'date')
    )
      shape = 'timestamp';
    else shape = 'text';
  }
  if (shape === null || shape === 'text') return { ...profile, kind: 'text', scale: 0 };
  if (shape === 'integer') {
    // Negative numbers reach one further than positive ones; keeping to the positive bound is safe.
    const kind =
      largestInteger <= INT32_MAX ? 'integer' : largestInteger <= INT64_MAX ? 'bigint' : 'decimal';
    return { ...profile, kind, precision: wholeDigits, scale: 0 };
  }
  if (shape === 'decimal') {
    return { ...profile, kind: 'decimal', precision: Math.max(1, wholeDigits) + profile.scale };
  }
  if (shape === 'date') return { ...profile, kind: 'date', scale: 0 };
  if (shape === 'timestamp') return { ...profile, kind: 'timestamp' };
  return { ...profile, kind: 'boolean', scale: 0 };
}

const DECIMAL_LIMITS: Record<SqlDialect, { precision: number; scale: number }> = {
  postgres: { precision: 1000, scale: 1000 },
  mysql: { precision: 65, scale: 30 },
  sqlite: { precision: Infinity, scale: Infinity },
  sqlserver: { precision: 38, scale: 38 },
};

/**
 * Settles a profile for one dialect: a decimal too wide for the dialect's exact numeric type is
 * stored as text rather than rounded into a float.
 */
export function fitColumn(profile: ColumnProfile, dialect: SqlDialect): ColumnProfile {
  if (profile.kind !== 'decimal') return profile;
  const limit = DECIMAL_LIMITS[dialect];
  if (profile.precision > limit.precision || profile.scale > limit.scale) {
    return { ...profile, kind: 'text', precision: 0, scale: 0 };
  }
  return profile;
}

/** The column type to declare, for a profile already settled with `fitColumn`. */
export function columnType(profile: ColumnProfile, dialect: SqlDialect): string {
  const { kind, precision, scale } = profile;
  switch (kind) {
    case 'integer':
      return dialect === 'mysql' || dialect === 'sqlserver' ? code`INT` : code`INTEGER`;
    case 'bigint':
      return dialect === 'sqlite' ? code`INTEGER` : code`BIGINT`;
    case 'decimal':
      if (dialect === 'sqlite') return code`NUMERIC`;
      if (dialect === 'postgres') return code`NUMERIC(${precision}, ${scale})`;
      return code`DECIMAL(${precision}, ${scale})`;
    case 'boolean':
      if (dialect === 'sqlite') return code`INTEGER`;
      return dialect === 'sqlserver' ? code`BIT` : code`BOOLEAN`;
    case 'date':
      return dialect === 'sqlite' ? code`TEXT` : code`DATE`;
    case 'timestamp':
      if (dialect === 'sqlite') return code`TEXT`;
      if (dialect === 'postgres') return code`TIMESTAMP`;
      if (dialect === 'sqlserver') return code`DATETIME2`;
      return scale > 0 ? code`DATETIME(${scale})` : code`DATETIME`;
    case 'text': {
      const chars = Math.max(1, profile.maxChars);
      if (dialect === 'postgres' || dialect === 'sqlite') return code`TEXT`;
      if (dialect === 'sqlserver') {
        const units = Math.max(1, profile.maxUnits);
        return units <= 4000 ? code`NVARCHAR(${units})` : code`NVARCHAR(MAX)`;
      }
      if (chars <= 255) return code`VARCHAR(${chars})`;
      if (profile.maxBytes <= 65535) return code`TEXT`;
      return profile.maxBytes <= 16777215 ? code`MEDIUMTEXT` : code`LONGTEXT`;
    }
  }
}

/** Quotes a name so that any characters, keywords included, are taken literally. */
export function quoteIdentifier(name: string, dialect: SqlDialect): string {
  if (dialect === 'mysql') return `\`${name.replaceAll('`', '``')}\``;
  if (dialect === 'sqlserver') return `[${name.replaceAll(']', ']]')}]`;
  return `"${name.replaceAll('"', '""')}"`;
}

/** A table name, optionally qualified by a schema with dots: `sales.orders`. */
export function quoteTableName(name: string, dialect: SqlDialect): string {
  const trimmed = name.trim();
  if (!trimmed) throw new ToolError(s.noTableName);
  const parts = trimmed.split('.').map((part) => part.trim());
  if (parts.some((part) => part === '')) throw new ToolError(s.badTableName);
  return parts.map((part) => quoteIdentifier(part, dialect)).join('.');
}

/**
 * A string literal. MySQL also treats a backslash as an escape by default, so it is doubled there;
 * SQL Server gets the N prefix so text outside its code page survives.
 */
export function quoteText(value: string, dialect: SqlDialect): string {
  if (value.includes('\0')) throw new ToolError(s.nulInText);
  let body = value.replaceAll("'", "''");
  if (dialect === 'mysql') body = body.replaceAll('\\', '\\\\');
  return dialect === 'sqlserver' ? `N'${body}'` : `'${body}'`;
}

/** One value written for a column of the given kind. */
export function literal(value: SqlCell, kind: ColumnKind, dialect: SqlDialect): string {
  if (value === null) return code`NULL`;
  switch (kind) {
    case 'integer':
    case 'bigint':
    case 'decimal':
      return value.replace(/^\+/, '');
    case 'boolean': {
      const truth = value.toLowerCase() === 'true';
      if (dialect === 'sqlite' || dialect === 'sqlserver') return truth ? '1' : '0';
      return truth ? code`TRUE` : code`FALSE`;
    }
    case 'date':
    case 'timestamp':
      if (value.includes('\0')) throw new ToolError(s.nulInText);
      return `'${value}'`;
    case 'text':
      return quoteText(value, dialect);
  }
}

export type SqlTableInput = {
  table: string;
  columns: readonly string[];
  /** Each row holds one cell per column; a short row is padded with NULL. */
  rows: readonly (readonly SqlCell[])[];
  detectTypes: boolean;
  createTable: boolean;
  /** Rows per INSERT statement; at least 1. SQL Server is held to 1000. */
  batchSize: number;
  /** Name the columns in each INSERT. Default true; off writes `INSERT INTO t VALUES`. */
  listColumns?: boolean;
  /** Wrap the statements in a transaction so a failure leaves nothing half inserted. */
  transaction?: boolean;
};

export type SqlColumn = { name: string; kind: ColumnKind; type: string };

export type SqlTableResult = {
  sql: string;
  columns: SqlColumn[];
  rows: number;
  /** INSERT statements written (CREATE TABLE not counted). */
  inserts: number;
  /** The batch size used, after SQL Server's ceiling was applied. */
  batchSize: number;
};

const TRANSACTION: Record<SqlDialect, { begin: string; commit: string }> = {
  postgres: { begin: code`BEGIN;`, commit: code`COMMIT;` },
  mysql: { begin: code`START TRANSACTION;`, commit: code`COMMIT;` },
  sqlite: { begin: code`BEGIN TRANSACTION;`, commit: code`COMMIT;` },
  sqlserver: { begin: code`BEGIN TRANSACTION;`, commit: code`COMMIT TRANSACTION;` },
};

export function emitTable(input: SqlTableInput, dialect: SqlDialect): SqlTableResult {
  if (input.columns.length === 0) throw new ToolError(s.noColumns);
  const table = quoteTableName(input.table, dialect);
  const width = input.columns.length;
  const cell = (row: readonly SqlCell[], index: number): SqlCell => row[index] ?? null;

  const columns = input.columns.map((name, index) => {
    const profile = fitColumn(
      inferColumn(
        input.rows.map((row) => cell(row, index)),
        input.detectTypes,
      ),
      dialect,
    );
    return { name, kind: profile.kind, type: columnType(profile, dialect) };
  });

  const statements: string[] = [];
  const names = columns.map((column) => quoteIdentifier(column.name, dialect));
  if (input.createTable) {
    const lines = columns.map((column, index) => `  ${names[index]} ${column.type}`);
    statements.push(code`CREATE TABLE ${table} (\n${lines.join(',\n')}\n);`);
  }

  let batchSize = Math.max(1, Math.floor(input.batchSize) || 1);
  if (dialect === 'sqlserver') batchSize = Math.min(batchSize, SQLSERVER_MAX_ROWS_PER_INSERT);

  const head =
    input.listColumns === false
      ? code`INSERT INTO ${table} VALUES`
      : code`INSERT INTO ${table} (${names.join(', ')}) VALUES`;
  let inserts = 0;
  for (let start = 0; start < input.rows.length; start += batchSize) {
    const tuples = input.rows.slice(start, start + batchSize).map((row, offset) => {
      const values: string[] = [];
      for (let index = 0; index < width; index += 1) {
        const column = columns[index];
        if (!column) continue;
        try {
          values.push(literal(cell(row, index), column.kind, dialect));
        } catch (error) {
          if (error instanceof ToolError) {
            throw new ToolError(error.message, {
              detail: s.nulDetail(start + offset + 1, column.name),
            });
          }
          throw error;
        }
      }
      return `  (${values.join(', ')})`;
    });
    statements.push(`${head}\n${tuples.join(',\n')};`);
    inserts += 1;
  }

  if (input.transaction) {
    statements.unshift(TRANSACTION[dialect].begin);
    statements.push(TRANSACTION[dialect].commit);
  }

  return {
    sql: statements.join('\n\n'),
    columns,
    rows: input.rows.length,
    inserts,
    batchSize,
  };
}
