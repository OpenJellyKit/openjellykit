import { describe, expect, it } from 'vitest';
import { ToolError } from '@/lib/errors';
import { generateInserts, type InsertOptions } from './logic';

const base: InsertOptions = {
  dialect: 'postgres',
  table: 'products',
  delimiter: 'auto',
  header: true,
  columns: '',
  detectTypes: true,
  emptyAsNull: true,
  batchSize: 100,
  transaction: false,
};

const run = (text: string, options: Partial<InsertOptions> = {}) =>
  generateInserts(text, { ...base, ...options });

describe('generateInserts', () => {
  it('turns rows pasted from a spreadsheet into one INSERT (a known answer)', async () => {
    const result = await run('sku\tprice\tname\nA-1\t8.50\tSencha\nA-2\t\tCafé ☕');
    expect(result.output).toBe(
      [
        'INSERT INTO "products" ("sku", "price", "name") VALUES',
        "  ('A-1', 8.50, 'Sencha'),",
        "  ('A-2', NULL, 'Café ☕');",
      ].join('\n'),
    );
    expect(result.summary).toBe('2 rows written in 1 INSERT statement.');
  });

  it('writes each dialect', async () => {
    const rows = 'id,ok\n1,true';
    expect((await run(rows, { dialect: 'mysql' })).output).toBe(
      'INSERT INTO `products` (`id`, `ok`) VALUES\n  (1, TRUE);',
    );
    expect((await run(rows, { dialect: 'sqlite' })).output).toContain('(1, 1)');
    expect((await run(rows, { dialect: 'sqlserver' })).output).toContain(
      'INTO [products] ([id], [ok])',
    );
  });

  it('quotes everything when number detection is off, and keeps empty text', async () => {
    const result = await run('id,n\n1,', { detectTypes: false, emptyAsNull: false });
    expect(result.output).toContain("('1', '')");
  });

  it('takes column names from the field when there is no header row', async () => {
    const result = await run('1,a\n2,b', { header: false, columns: 'id, "label, short"' });
    expect(result.output).toContain('("id", "label, short")');
    expect(result.output).toContain("(2, 'b')");
  });

  it('lists no columns when none are named', async () => {
    const result = await run('1,a', { header: false });
    expect(result.output).toBe('INSERT INTO "products" VALUES\n  (1, \'a\');');
  });

  it('refuses a column list of the wrong length', async () => {
    try {
      await run('1,a,x', { header: false, columns: 'id,label' });
      expect.unreachable();
    } catch (error) {
      expect(error).toBeInstanceOf(ToolError);
      expect((error as ToolError).message).toBe(
        '2 column names given, but the widest row has 3 values.',
      );
      expect((error as ToolError).detail).toBe(
        'List one name per column, or leave the names empty.',
      );
    }
  });

  it('batches and wraps in a transaction', async () => {
    const text = ['n', ...Array.from({ length: 250 }, (_, i) => String(i))].join('\n');
    const result = await run(text, { batchSize: 100, transaction: true });
    expect(result.summary).toBe('250 rows written in 3 INSERT statements.');
    expect(result.output.startsWith('BEGIN;')).toBe(true);
    expect(result.output.endsWith('COMMIT;')).toBe(true);
  });

  it('caps SQL Server batches and says so', async () => {
    const text = ['n', ...Array.from({ length: 1200 }, (_, i) => String(i))].join('\n');
    const result = await run(text, { dialect: 'sqlserver', batchSize: 5000 });
    expect(result.summary).toContain('2 INSERT statements');
    expect(result.summary).toContain('SQL Server takes at most 1000 rows per INSERT');
  });

  it('refuses a header with no rows, and empty input', async () => {
    await expect(run('a,b')).rejects.toThrow('There are no rows to insert below the column names.');
    await expect(run('')).rejects.toThrow('There is no CSV to read.');
  });
});
