import { describe, expect, it } from 'vitest';
import { ToolError } from '@/lib/errors';
import { convert, quoteIdentifier, quoteString } from './logic';
import type { Options } from './options';
import { s } from './strings';

const base: Options = { table: 'items', dialect: 'generic', createTable: true, batch: '1' };
const sql = (input: string, options: Partial<Options> = {}) =>
  convert(input, { ...base, ...options }).output;

function errorOf(input: string, options: Partial<Options> = {}): ToolError {
  try {
    sql(input, options);
  } catch (error) {
    if (error instanceof ToolError) return error;
    throw error;
  }
  throw new Error('expected a ToolError');
}

describe('convert', () => {
  it('writes CREATE TABLE and one INSERT per row', () => {
    const doc = '[{"id":1,"name":"Ana","ok":true},{"id":2,"name":null,"ok":false,"extra":1.5}]';
    expect(sql(doc)).toBe(
      [
        'CREATE TABLE "items" (',
        '  "id" INTEGER,',
        '  "name" TEXT,',
        '  "ok" BOOLEAN,',
        '  "extra" DOUBLE PRECISION',
        ');',
        '',
        `INSERT INTO "items" ("id", "name", "ok", "extra") VALUES (1, 'Ana', TRUE, NULL);`,
        `INSERT INTO "items" ("id", "name", "ok", "extra") VALUES (2, NULL, FALSE, 1.5);`,
        '',
      ].join('\n'),
    );
    expect(convert(doc, base).notice).toEqual({
      tone: 'ok',
      text: '2 rows and 4 columns in 2 INSERT statements.',
    });
  });

  it('batches rows into multi-row INSERTs', () => {
    const doc = JSON.stringify(Array.from({ length: 250 }, (_, i) => ({ n: i })));
    const out = sql(doc, { batch: '100', createTable: false });
    expect(out.match(/INSERT INTO/g)).toHaveLength(3);
    expect(out.startsWith('INSERT INTO "items" ("n") VALUES\n  (0),\n  (1),')).toBe(true);
    expect(out.endsWith('  (248),\n  (249);\n')).toBe(true);
    expect(convert(doc, { ...base, batch: '1000' }).notice.text).toBe(
      '250 rows and 1 column in 1 INSERT statement.',
    );
  });

  it('follows each dialect’s quoting, booleans and types', () => {
    const doc = '{"user id":7,"on":true,"meta":{"a":[1]},"note":"it\'s C:\\\\x"}';
    expect(sql(doc, { dialect: 'mysql' })).toBe(
      [
        'CREATE TABLE `items` (',
        '  `user id` INT,',
        '  `on` BOOLEAN,',
        '  `meta` JSON,',
        '  `note` TEXT',
        ');',
        '',
        "INSERT INTO `items` (`user id`, `on`, `meta`, `note`) VALUES (7, TRUE, '{\"a\":[1]}', 'it''s C:\\\\x');",
        '',
      ].join('\n'),
    );
    expect(sql(doc, { dialect: 'sqlserver', createTable: false })).toBe(
      "INSERT INTO [items] ([user id], [on], [meta], [note]) VALUES (7, 1, N'{\"a\":[1]}', N'it''s C:\\x');\n",
    );
    expect(sql(doc, { dialect: 'sqlite' })).toContain('"on" INTEGER');
    expect(sql(doc, { dialect: 'sqlite' })).toContain(
      "VALUES (7, 1, '{\"a\":[1]}', 'it''s C:\\x');",
    );
    expect(sql(doc, { dialect: 'postgres' })).toContain('"meta" JSONB');
  });

  it('widens column types and keeps numbers exact', () => {
    const doc =
      '[{"a":1,"b":1,"c":1,"d":2147483647,"e":null},{"a":3000000000,"b":1.10,"c":"x","d":-2147483648,"e":null},{"a":12345678901234567890}]';
    const out = sql(doc);
    expect(out).toContain('"a" NUMERIC');
    expect(out).toContain('"b" DOUBLE PRECISION');
    expect(out).toContain('"c" TEXT');
    expect(out).toContain('"d" INTEGER');
    expect(out).toContain('"e" TEXT');
    expect(out).toContain("VALUES (1, 1, '1', 2147483647, NULL);");
    expect(out).toContain("VALUES (3000000000, 1.10, 'x', -2147483648, NULL);");
    expect(out).toContain('VALUES (12345678901234567890, NULL, NULL, NULL, NULL);');
    expect(sql('[{"a":2147483648}]')).toContain('"a" BIGINT');
    expect(sql('[{"a":-9223372036854775808}]')).toContain('"a" BIGINT');
    expect(sql('[{"a":9223372036854775808}]')).toContain('"a" NUMERIC');
    expect(sql('[{"a":9223372036854775808}]', { dialect: 'sqlserver' })).toContain(
      '[a] DECIMAL(38, 0)',
    );
  });

  it('neutralises hostile names and values', () => {
    const doc = '{"x\\"); DROP TABLE t; --":"\'); DROP TABLE t; --","__proto__":"😀 é"}';
    const out = sql(doc, { table: 'we"ird' });
    expect(out).toContain('CREATE TABLE "we""ird" (\n  "x""); DROP TABLE t; --" TEXT,');
    expect(out).toContain(`VALUES ('''); DROP TABLE t; --', '😀 é');`);
    expect(sql('{"a]":"b"}', { dialect: 'sqlserver', table: 'x]' })).toContain(
      'INSERT INTO [x]]] ([a]]]) VALUES',
    );
    expect(sql('{"a`":1}', { dialect: 'mysql', createTable: false })).toBe(
      'INSERT INTO `items` (`a```) VALUES (1);\n',
    );
  });

  it('splits a schema from the table name', () => {
    expect(sql('{"a":1}', { table: ' sales.orders ', createTable: false })).toBe(
      'INSERT INTO "sales"."orders" ("a") VALUES (1);\n',
    );
  });

  it.each<[string, Partial<Options>, string]>([
    ['[]', {}, s.emptyArray],
    ['[{"a":1},2]', {}, 'Item 2 of the array is a number, not an object.'],
    ['[[1]]', {}, 'Item 1 of the array is an array, not an object.'],
    ['"x"', {}, s.notRows],
    ['[{}]', {}, s.noColumns],
    ['[{"":1}]', {}, 'Item 1 has a key that is empty, which cannot be a column name.'],
    ['{"a":1}', { table: '  ' }, s.noTable],
    ['{"a":1}', { table: 'a..b' }, s.badTable],
  ])('rejects %s', (input, options, message) => {
    expect(errorOf(input, options).message).toBe(message);
  });

  it('converts a large array', () => {
    const doc = JSON.stringify(Array.from({ length: 20000 }, (_, i) => ({ id: i, name: `n${i}` })));
    const out = sql(doc, { batch: '1000' });
    expect(out.match(/INSERT INTO/g)).toHaveLength(20);
  });
});

describe('quoting', () => {
  it('quotes identifiers and strings', () => {
    expect(quoteIdentifier('a"b', 'postgres')).toBe('"a""b"');
    expect(quoteString("O'Neil\\", 'postgres')).toBe("'O''Neil\\'");
    expect(quoteString("O'Neil\\\0", 'mysql')).toBe("'O''Neil\\\\\\0'");
    expect(quoteString('日本', 'sqlserver')).toBe("N'日本'");
  });
});
