import { describe, expect, it } from 'vitest';
import { ToolError } from '@/lib/errors';
import {
  columnType,
  emitTable,
  fitColumn,
  inferColumn,
  literal,
  quoteIdentifier,
  quoteTableName,
  quoteText,
  type SqlDialect,
  type SqlTableInput,
} from './index';

const base: SqlTableInput = {
  table: 'people',
  columns: ['id', 'name'],
  rows: [
    ['1', 'Ada'],
    ['2', "O'Brien"],
  ],
  detectTypes: true,
  createTable: true,
  batchSize: 500,
};

function typeFor(values: (string | null)[], dialect: SqlDialect = 'postgres'): string {
  return columnType(fitColumn(inferColumn(values), dialect), dialect);
}

describe('quoting', () => {
  it('quotes identifiers in each dialect, doubling the closing character', () => {
    expect(quoteIdentifier('my "col"', 'postgres')).toBe('"my ""col"""');
    expect(quoteIdentifier('my `col`', 'mysql')).toBe('`my ``col```');
    expect(quoteIdentifier('a]b', 'sqlserver')).toBe('[a]]b]');
    expect(quoteIdentifier('select', 'sqlite')).toBe('"select"');
  });

  it('quotes text, doubling quotes, and backslashes only for MySQL', () => {
    expect(quoteText("it's", 'postgres')).toBe("'it''s'");
    expect(quoteText('a\\b', 'postgres')).toBe("'a\\b'");
    expect(quoteText('a\\b', 'mysql')).toBe("'a\\\\b'");
    expect(quoteText('Zoë 😀', 'sqlserver')).toBe("N'Zoë 😀'");
    expect(quoteText('', 'sqlite')).toBe("''");
  });

  it('refuses a NUL character', () => {
    expect(() => quoteText('a\0b', 'postgres')).toThrow(ToolError);
  });

  it('splits a schema-qualified table name', () => {
    expect(quoteTableName(' sales . orders ', 'postgres')).toBe('"sales"."orders"');
    expect(quoteTableName('dbo.t', 'sqlserver')).toBe('[dbo].[t]');
    expect(() => quoteTableName('  ', 'postgres')).toThrow('Enter a table name.');
    expect(() => quoteTableName('a..b', 'postgres')).toThrow(
      'A table name cannot have an empty part between dots.',
    );
  });
});

describe('inferColumn', () => {
  it('finds integers, widening to BIGINT past 2^31 and to an exact decimal past 2^63', () => {
    expect(typeFor(['1', '-20', '+3'])).toBe('INTEGER');
    expect(typeFor(['2147483647'])).toBe('INTEGER');
    expect(typeFor(['2147483648'])).toBe('BIGINT');
    expect(typeFor(['9223372036854775807'])).toBe('BIGINT');
    expect(typeFor(['9223372036854775808'])).toBe('NUMERIC(19, 0)');
    expect(typeFor(['1', '2'], 'mysql')).toBe('INT');
  });

  it('keeps leading zeros as text', () => {
    expect(inferColumn(['007', '12']).kind).toBe('text');
    expect(inferColumn(['00.5']).kind).toBe('text');
  });

  it('sizes decimals from the widest whole part and the longest fraction', () => {
    expect(typeFor(['12.5', '3.125', '100'])).toBe('NUMERIC(6, 3)');
    expect(typeFor(['0.5'], 'mysql')).toBe('DECIMAL(2, 1)');
    expect(typeFor(['0.5'], 'sqlite')).toBe('NUMERIC');
  });

  it('falls back to text when a decimal is too wide for the dialect', () => {
    const wide = `1.${'1'.repeat(40)}`;
    expect(typeFor([wide], 'sqlserver')).toBe('NVARCHAR(42)');
    expect(typeFor([wide], 'postgres')).toBe('NUMERIC(41, 40)');
  });

  it('finds booleans, dates and timestamps, and rejects impossible dates', () => {
    expect(typeFor(['true', 'FALSE'], 'postgres')).toBe('BOOLEAN');
    expect(typeFor(['true'], 'sqlserver')).toBe('BIT');
    expect(typeFor(['2024-02-29'])).toBe('DATE');
    expect(inferColumn(['2023-02-29']).kind).toBe('text');
    expect(typeFor(['2024-01-05', '2024-01-05T10:30'])).toBe('TIMESTAMP');
    expect(typeFor(['2024-01-05 10:30:00.123'], 'mysql')).toBe('DATETIME(3)');
    expect(inferColumn(['2024-01-05T25:00']).kind).toBe('text');
  });

  it('ignores nulls, and calls an all-null column text', () => {
    expect(inferColumn([null, '4', null]).kind).toBe('integer');
    expect(typeFor([null, null], 'mysql')).toBe('VARCHAR(1)');
  });

  it('measures text in the unit each dialect counts', () => {
    const profile = inferColumn(['😀😀', 'abc']);
    expect(profile.maxChars).toBe(3);
    expect(profile.maxUnits).toBe(4);
    expect(columnType(profile, 'mysql')).toBe('VARCHAR(3)');
    expect(columnType(profile, 'sqlserver')).toBe('NVARCHAR(4)');
    expect(typeFor(['x'.repeat(300)], 'mysql')).toBe('TEXT');
    expect(typeFor(['x'.repeat(70000)], 'mysql')).toBe('MEDIUMTEXT');
    expect(typeFor(['x'.repeat(5000)], 'sqlserver')).toBe('NVARCHAR(MAX)');
  });

  it('types everything as text when detection is off', () => {
    expect(inferColumn(['1', '2'], false).kind).toBe('text');
  });

  it('mixes numbers and words into text', () => {
    expect(inferColumn(['1', 'two']).kind).toBe('text');
    expect(inferColumn(['two', '1']).kind).toBe('text');
  });
});

describe('literal', () => {
  it('writes numbers exactly as given, without a plus sign', () => {
    expect(literal('+12345678901234567890.10', 'decimal', 'postgres')).toBe(
      '12345678901234567890.10',
    );
  });

  it('writes booleans per dialect', () => {
    expect(literal('True', 'boolean', 'postgres')).toBe('TRUE');
    expect(literal('false', 'boolean', 'sqlite')).toBe('0');
    expect(literal('TRUE', 'boolean', 'sqlserver')).toBe('1');
  });

  it('writes NULL for null and quotes dates', () => {
    expect(literal(null, 'text', 'mysql')).toBe('NULL');
    expect(literal('2024-01-05', 'date', 'sqlserver')).toBe("'2024-01-05'");
  });
});

describe('emitTable', () => {
  it('writes CREATE TABLE and one INSERT (a known answer)', () => {
    expect(emitTable(base, 'postgres').sql).toBe(
      [
        'CREATE TABLE "people" (',
        '  "id" INTEGER,',
        '  "name" TEXT',
        ');',
        '',
        'INSERT INTO "people" ("id", "name") VALUES',
        "  (1, 'Ada'),",
        "  (2, 'O''Brien');",
      ].join('\n'),
    );
  });

  it('batches rows and reports the counts', () => {
    const rows = Array.from({ length: 5 }, (_, index) => [String(index), 'x']);
    const result = emitTable({ ...base, rows, createTable: false, batchSize: 2 }, 'mysql');
    expect(result.inserts).toBe(3);
    expect(result.sql.match(/INSERT INTO/g)).toHaveLength(3);
    expect(result.sql.startsWith('INSERT INTO `people` (`id`, `name`) VALUES')).toBe(true);
  });

  it('holds SQL Server to 1000 rows per INSERT', () => {
    const rows = Array.from({ length: 2500 }, (_, index) => [String(index), 'x']);
    const result = emitTable({ ...base, rows, batchSize: 5000 }, 'sqlserver');
    expect(result.batchSize).toBe(1000);
    expect(result.inserts).toBe(3);
  });

  it('pads short rows with NULL and treats a zero batch as one row each', () => {
    const result = emitTable(
      { ...base, rows: [['1'], ['2', 'b']], createTable: false, batchSize: 0 },
      'sqlite',
    );
    expect(result.inserts).toBe(2);
    expect(result.sql).toContain('(1, NULL)');
  });

  it('writes only CREATE TABLE when there are no rows', () => {
    const result = emitTable({ ...base, rows: [] }, 'postgres');
    expect(result.inserts).toBe(0);
    expect(result.sql).not.toContain('INSERT');
  });

  it('handles a column called __proto__ and Unicode names', () => {
    const result = emitTable(
      { ...base, columns: ['__proto__', '名前'], rows: [['1', '東京']] },
      'postgres',
    );
    expect(result.sql).toContain('"__proto__" INTEGER');
    expect(result.sql).toContain("(1, '東京')");
  });

  it('names the row and column of a NUL character', () => {
    try {
      emitTable(
        {
          ...base,
          rows: [
            ['1', 'ok'],
            ['2', 'a\0'],
          ],
        },
        'postgres',
      );
      expect.unreachable();
    } catch (error) {
      expect(error).toBeInstanceOf(ToolError);
      expect((error as ToolError).detail).toBe('Row 2, column “name”.');
    }
  });

  it('can leave out the column list and wrap everything in a transaction', () => {
    const plain = emitTable({ ...base, createTable: false, listColumns: false }, 'sqlite');
    expect(plain.sql.startsWith('INSERT INTO "people" VALUES\n')).toBe(true);
    const wrapped = emitTable({ ...base, createTable: false, transaction: true }, 'sqlserver');
    expect(wrapped.sql.startsWith('BEGIN TRANSACTION;\n\nINSERT INTO [people]')).toBe(true);
    expect(wrapped.sql.endsWith(';\n\nCOMMIT TRANSACTION;')).toBe(true);
    expect(emitTable({ ...base, transaction: true }, 'mysql').sql).toMatch(
      /^START TRANSACTION;[\s\S]*COMMIT;$/,
    );
  });

  it('refuses no columns', () => {
    expect(() => emitTable({ ...base, columns: [] }, 'postgres')).toThrow(
      'There are no columns to write.',
    );
  });

  it('copes with a large table', () => {
    const rows = Array.from({ length: 50000 }, (_, index) => [String(index), `name ${index}`]);
    const result = emitTable({ ...base, rows, batchSize: 1000 }, 'postgres');
    expect(result.inserts).toBe(50);
  });
});
