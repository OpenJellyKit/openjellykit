import { describe, expect, it } from 'vitest';
import { csvToSql, type CsvToSqlOptions } from './logic';

const base: CsvToSqlOptions = {
  dialect: 'postgres',
  table: 'orders',
  delimiter: 'auto',
  header: true,
  detectTypes: true,
  createTable: true,
  emptyAsNull: true,
  batchSize: 500,
};

const run = (csv: string, options: Partial<CsvToSqlOptions> = {}) =>
  csvToSql(csv, { ...base, ...options });

describe('csvToSql', () => {
  it('writes a typed table and its rows (a known answer)', async () => {
    const result = await run(
      'id,price,day,ok,name\n1,9.50,2026-01-02,true,Zoë\n2,10,2026-01-03,false,',
    );
    expect(result.output).toBe(
      [
        'CREATE TABLE "orders" (',
        '  "id" INTEGER,',
        '  "price" NUMERIC(4, 2),',
        '  "day" DATE,',
        '  "ok" BOOLEAN,',
        '  "name" TEXT',
        ');',
        '',
        'INSERT INTO "orders" ("id", "price", "day", "ok", "name") VALUES',
        "  (1, 9.50, '2026-01-02', TRUE, 'Zoë'),",
        "  (2, 10, '2026-01-03', FALSE, NULL);",
      ].join('\n'),
    );
    expect(result.summary).toBe('2 rows and 5 columns written in 1 INSERT statement.');
  });

  it('writes MySQL, SQLite and SQL Server', async () => {
    const csv = 'a,b\n1,x';
    expect((await run(csv, { dialect: 'mysql' })).output).toContain('`b` VARCHAR(1)');
    expect((await run(csv, { dialect: 'sqlite' })).output).toContain('"b" TEXT');
    expect((await run(csv, { dialect: 'sqlserver' })).output).toContain("(1, N'x')");
  });

  it('can type every column as text and keep empty cells as empty text', async () => {
    const result = await run('a,b\n1,', { detectTypes: false, emptyAsNull: false });
    expect(result.output).toContain('"a" TEXT');
    expect(result.output).toContain("('1', '')");
  });

  it('leaves out CREATE TABLE and batches rows', async () => {
    const csv = ['n', ...Array.from({ length: 5 }, (_, i) => String(i))].join('\n');
    const result = await run(csv, { createTable: false, batchSize: 2 });
    expect(result.output.startsWith('INSERT')).toBe(true);
    expect(result.summary).toBe('5 rows and 1 column written in 3 INSERT statements.');
  });

  it('names columns itself without a header, and reports ragged rows', async () => {
    expect((await run('1,2\n3,4', { header: false })).output).toContain('"column_2" INTEGER');
    const ragged = await run('a,b\n1');
    expect(ragged.summary).toContain('1 row had a different number of fields');
    expect(ragged.output).toContain('(1, NULL)');
  });

  it('says when SQL Server forced smaller batches', async () => {
    const csv = ['n', ...Array.from({ length: 1500 }, (_, i) => String(i))].join('\n');
    const result = await run(csv, { dialect: 'sqlserver', batchSize: 2000 });
    expect(result.summary).toContain('SQL Server takes at most 1000 rows per INSERT');
  });

  it('refuses empty input and an empty table name', async () => {
    await expect(run('   ')).rejects.toThrow('There is no CSV to read.');
    await expect(run('a\n1', { table: '' })).rejects.toThrow('Enter a table name.');
  });

  it('treats injection attempts as plain text', async () => {
    const result = await run(`name\n"x'); DROP TABLE orders; --"`);
    expect(result.output).toContain("('x''); DROP TABLE orders; --')");
  });
});
