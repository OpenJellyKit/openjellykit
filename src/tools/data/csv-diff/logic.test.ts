import { describe, expect, it } from 'vitest';
import { defaultValues } from '@/lib/fields';
import { buildReadout, compareTables, diffTables, SHOWN_CHANGES, type DiffOptions } from './logic';
import { fields } from './options';
import { s } from './strings';

const opts = (over: Partial<DiffOptions> = {}): DiffOptions => ({
  ...defaultValues(fields),
  ...over,
});

describe('diffTables', () => {
  it('finds added, removed and changed rows by key in the sample', async () => {
    const diff = await diffTables(s.sampleBefore, s.sampleAfter, opts({ key: 'id' }));
    expect(diff).toMatchObject({
      added: 1,
      removed: 1,
      changedRows: 2,
      unchanged: 1,
      changedCells: 2,
    });
    expect(diff.changes).toEqual([
      {
        kind: 'changed',
        key: '1',
        column: 'email',
        before: 'avery@example.com',
        after: 'avery@example.org',
      },
      { kind: 'changed', key: '2', column: 'plan', before: 'Free', after: 'Pro' },
      { kind: 'removed', key: '3', cells: ['3', 'Lars Berg', 'lars@example.com', 'Pro'] },
      { kind: 'added', key: '5', cells: ['5', 'Nkosi, Thabo', 'thabo@example.com', 'Free'] },
    ]);
  });

  it('compares row by row when no key is named', async () => {
    const diff = await diffTables('a,b\n1,2\n3,4', 'a,b\n1,2\n3,5\n6,7', opts());
    expect(diff.changes).toEqual([
      { kind: 'changed', key: 'Row 2', column: 'b', before: '4', after: '5' },
      { kind: 'added', key: 'Row 3', cells: ['6', '7'] },
    ]);
  });

  it('matches columns by name whatever their order, and lists the unshared ones', async () => {
    const diff = await diffTables(
      'id,name,old\n1,Ann,x',
      'name,id,new\nAnn,1,y',
      opts({ key: 'id' }),
    );
    expect(diff.changes).toEqual([]);
    expect(diff.removedColumns).toEqual(['old']);
    expect(diff.addedColumns).toEqual(['new']);
  });

  it('matches columns by position without a header', async () => {
    const diff = await diffTables('1;a\n2;b', '2;B\n1;a;extra', opts({ header: false, key: '#1' }));
    expect(diff.changes).toEqual([
      { kind: 'changed', key: '2', column: 'column_2', before: 'b', after: 'B' },
    ]);
    expect(diff.addedColumns).toEqual(['column_3']);
  });

  it('ignores case and spaces only when asked', async () => {
    const before = 'id,v\nK1, Café ';
    const after = 'id,v\nk1,CAFÉ';
    expect((await diffTables(before, after, opts({ key: 'id' }))).added).toBe(1);
    const loose = await diffTables(
      before,
      after,
      opts({ key: 'id', ignoreCase: true, trim: true }),
    );
    expect(loose).toMatchObject({ added: 0, removed: 0, changedRows: 0, unchanged: 1 });
  });

  it('pairs duplicate keys in order and counts them', async () => {
    const diff = await diffTables('k,v\na,1\na,2\na,3', 'k,v\na,1\na,9', opts({ key: 'k' }));
    expect(diff.duplicateKeys).toBe(1);
    expect(diff.changes).toEqual([
      { kind: 'changed', key: 'a', column: 'v', before: '2', after: '9' },
      { kind: 'removed', key: 'a', cells: ['a', '3'] },
    ]);
  });

  it('handles composite keys, Unicode and __proto__', async () => {
    const diff = await diffTables(
      'a,b,v\n__proto__,😀,1\nx,日本,2',
      'b,a,v\n日本,x,2\n😀,__proto__,3',
      opts({ key: 'a, b' }),
    );
    expect(diff.changes).toEqual([
      { kind: 'changed', key: '__proto__ | 😀', column: 'v', before: '1', after: '3' },
    ]);
  });

  it('treats differently encoded accents as a change and empty-key rows as rows', async () => {
    const diff = await diffTables(
      'id,name\n1,caf\u00e9\n,blank\n2,x',
      'id,name\n1,cafe\u0301\n,blank\n2,x\n2,y',
      opts({ key: 'id' }),
    );
    expect(diff.changes).toEqual([
      { kind: 'changed', key: '1', column: 'name', before: 'caf\u00e9', after: 'cafe\u0301' },
      { kind: 'added', key: '2', cells: ['2', 'y'] },
    ]);
    expect(diff.unchanged).toBe(2);
    expect(diff.duplicateKeys).toBe(1);
  });

  it('reports identical tables', async () => {
    const diff = await diffTables('a\n1', 'a\n1', opts());
    expect(buildReadout(diff).summary).toEqual({ tone: 'ok', text: s.identical });
  });

  it('refuses a key it cannot use', async () => {
    await expect(diffTables('a\n1', 'b\n1', opts({ key: 'a' }))).rejects.toThrow(
      s.keyMissingAfter('a'),
    );
    await expect(diffTables('a\n1', 'a\n1', opts({ key: 'z' }))).rejects.toThrow(
      'Original table: There is no column called “z”.',
    );
    await expect(diffTables('a\n1', '  ', opts())).rejects.toThrow(
      'Changed table: There is no CSV to read.',
    );
  });

  it('copes with large tables', async () => {
    const make = (shift: number) =>
      [
        'id,v',
        ...Array.from({ length: 40_000 }, (_, i) => `${i},${i % 1000 === 0 ? i + shift : i}`),
      ].join('\n');
    const diff = await diffTables(make(0), make(1), opts({ key: 'id' }));
    expect(diff.changedRows).toBe(40);
    expect(diff.unchanged).toBe(39_960);
  });
});

describe('compareTables', () => {
  it('builds a readout and a full report', async () => {
    const outcome = await compareTables(s.sampleBefore, s.sampleAfter, opts({ key: 'id' }));
    if (!outcome.ok) throw new Error('expected a comparison');
    expect(outcome.readout.summary).toEqual({ tone: 'warn', text: '4 differences found.' });
    expect(outcome.report).toBe(
      'change,key,column,before,after\n' +
        'Changed,1,email,avery@example.com,avery@example.org\n' +
        'Changed,2,plan,Free,Pro\n' +
        'Removed,3,,3 | Lars Berg | lars@example.com | Pro,\n' +
        'Added,5,,,"5 | Nkosi, Thabo | thabo@example.com | Free"',
    );
  });

  it('caps the on-page table but not the report', async () => {
    const after = ['n', ...Array.from({ length: 600 }, (_, i) => String(i))].join('\n');
    const outcome = await compareTables('n', after, opts());
    if (!outcome.ok) throw new Error('expected a comparison');
    const table = outcome.readout.sections.find((section) => section.kind === 'table');
    expect(table && table.kind === 'table' ? table.rows.length : 0).toBe(SHOWN_CHANGES);
    expect(outcome.report?.split('\n')).toHaveLength(601);
  });

  it('returns failures as data', async () => {
    expect(await compareTables('a\n1', 'b\n1', opts({ key: 'a' }))).toEqual({
      ok: false,
      message: s.keyMissingAfter('a'),
      detail: undefined,
    });
  });
});
