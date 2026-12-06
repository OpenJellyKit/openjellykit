import { describe, expect, it } from 'vitest';
import { defaultValues } from '@/lib/fields';
import {
  describeJoin,
  joinOutcome,
  joinTables,
  MAX_CELLS,
  MAX_OUTPUT_MB,
  type JoinOptions,
} from './logic';
import { fields } from './options';
import { s } from './strings';

const base: JoinOptions = { ...defaultValues(fields) };
const opts = (over: Partial<JoinOptions> = {}): JoinOptions => ({ ...base, ...over });

const LEFT = 'id,name\n1,Ann\n2,Bo\n3,Cy';
const RIGHT = 'id,city\n2,Oslo\n3,Lima\n3,Rome\n4,Pune';

describe('joinTables', () => {
  it('inner join keeps matches only, one row per pair', async () => {
    const { output, stats } = await joinTables(LEFT, RIGHT, opts({ how: 'inner' }));
    expect(output).toBe('id,name,city\n2,Bo,Oslo\n3,Cy,Lima\n3,Cy,Rome');
    expect(stats).toMatchObject({
      outputRows: 3,
      matchedLeft: 2,
      unmatchedLeft: 1,
      unmatchedRight: 1,
      duplicateRightKeys: 1,
    });
  });

  it('left join keeps every left row', async () => {
    const { output } = await joinTables(LEFT, RIGHT, opts({ how: 'left' }));
    expect(output).toBe('id,name,city\n1,Ann,\n2,Bo,Oslo\n3,Cy,Lima\n3,Cy,Rome');
  });

  it('right join keeps every right row in right order, filling the key from the right', async () => {
    const { output, stats } = await joinTables(LEFT, RIGHT, opts({ how: 'right' }));
    expect(output).toBe('id,name,city\n2,Bo,Oslo\n3,Cy,Lima\n3,Cy,Rome\n4,,Pune');
    expect(stats).toMatchObject({ matchedLeft: 2, unmatchedLeft: 1, unmatchedRight: 1 });
  });

  it('full outer join keeps both sides', async () => {
    const { output, stats } = await joinTables(LEFT, RIGHT, opts({ how: 'full' }));
    expect(output).toBe('id,name,city\n1,Ann,\n2,Bo,Oslo\n3,Cy,Lima\n3,Cy,Rome\n4,,Pune');
    expect(stats.outputRows).toBe(5);
  });

  it('guesses the first shared column as the key when none is named', async () => {
    const { output } = await joinTables(
      'sku,qty\nA,1\nB,2',
      'price,sku\n9.5,B\n3,A',
      opts({ how: 'inner' }),
    );
    expect(output).toBe('sku,qty,price\nA,1,3\nB,2,9.5');
  });

  it('joins on differently named and composite keys', async () => {
    const left = 'first,last,age\nAnn,Lee,30\nAnn,Kim,41';
    const right = 'surname,given,team\nKim,Ann,Red\nLee,Bo,Blue';
    const { output } = await joinTables(
      left,
      right,
      opts({ how: 'left', leftKey: 'first, last', rightKey: 'given, surname' }),
    );
    expect(output).toBe('first,last,age,team\nAnn,Lee,30,\nAnn,Kim,41,Red');
  });

  it('ignores case and surrounding spaces by default, and can be strict', async () => {
    const left = 'k,v\n  ÉCOLE ,1';
    const right = 'k,w\nécole,2';
    expect((await joinTables(left, right, opts({ how: 'inner' }))).stats.outputRows).toBe(1);
    expect(
      (await joinTables(left, right, opts({ how: 'inner', matchCase: true }))).stats.outputRows,
    ).toBe(0);
    expect(
      (await joinTables(left, right, opts({ how: 'inner', trim: false }))).stats.outputRows,
    ).toBe(0);
  });

  it('never matches empty keys', async () => {
    const { output } = await joinTables('k,a\n,1\nx,2', 'k,b\n,3\nx,4', opts({ how: 'full' }));
    expect(output).toBe('k,a,b\n,1,\nx,2,4\n,,3');
  });

  it('renames right columns whose names the left already uses', async () => {
    const { output } = await joinTables(
      'id,note\n1,a',
      'id,note,note_2\n1,b,c',
      opts({ how: 'inner' }),
    );
    expect(output.split('\n')[0]).toBe('id,note,note_2,note_2_2');
  });

  it('works without a header row, by position', async () => {
    const { output } = await joinTables(
      '1;x\n2;y',
      '2;Z\n1;W',
      opts({ header: false, leftKey: '#1', how: 'inner' }),
    );
    expect(output).toBe('1;x;W\n2;y;Z');
  });

  it('keeps Unicode, quotes and a __proto__ key intact', async () => {
    const { output } = await joinTables(
      'key,v\n__proto__,"a, ""b"""\n😀,é',
      'key,w\n😀,日本\n__proto__,ok',
      opts({ how: 'inner' }),
    );
    expect(output).toBe('key,v,w\n__proto__,"a, ""b""",ok\n😀,é,日本');
  });

  it('refuses keys it cannot use, naming the side', async () => {
    await expect(joinTables('a\n1', 'b\n1', opts())).rejects.toThrow(s.noSharedColumn);
    await expect(joinTables('a\n1', 'a\n1', opts({ leftKey: 'zz' }))).rejects.toThrow(
      'Left table: There is no column called “zz”.',
    );
    await expect(joinTables('a\n1', 'a\n1', opts({ leftKey: 'a', rightKey: 'q' }))).rejects.toThrow(
      'Right table: There is no column called “q”.',
    );
    await expect(
      joinTables('a,b\n1,2', 'a,b\n1,2', opts({ leftKey: 'a,b', rightKey: 'a' })),
    ).rejects.toThrow(s.keyCountMismatch(2, 1));
    await expect(joinTables('   ', 'a\n1', opts())).rejects.toThrow(
      'Left table: There is no CSV to read.',
    );
  });

  it('stops before a many-to-many join grows past the cell limit', async () => {
    const rows = Array.from({ length: 4000 }, () => 'k,v').join('\n');
    const side = `key,val\n${rows}`;
    // 4000 × 4000 matches × 3 columns is far past the limit.
    await expect(joinTables(side, side, opts({ how: 'inner' }))).rejects.toThrow(
      s.tooLarge(MAX_CELLS.toLocaleString('en-US')),
    );
  });

  it('stops before the joined text grows too large to show or download', async () => {
    // Few cells, but one 1 MB cell repeated on 100 rows: far past the text limit.
    const left = `key,big\nk,${'x'.repeat(1_000_000)}`;
    const right = ['key,n', ...Array.from({ length: 100 }, (_, i) => `k,${i}`)].join('\n');
    await expect(joinTables(left, right, opts({ how: 'inner' }))).rejects.toThrow(
      s.tooLong(MAX_OUTPUT_MB),
    );
  });

  it('joins a large table quickly', async () => {
    const left = ['id,n', ...Array.from({ length: 50_000 }, (_, i) => `${i},${i * 2}`)].join('\n');
    const right = ['id,sq', ...Array.from({ length: 50_000 }, (_, i) => `${i},${i * i}`)].join(
      '\n',
    );
    const { stats, output } = await joinTables(left, right, opts({ how: 'inner' }));
    expect(stats.outputRows).toBe(50_000);
    expect(output.endsWith('49999,99998,2499900001')).toBe(true);
  });
});

describe('joinOutcome and describeJoin', () => {
  it('returns failures as data', async () => {
    expect(await joinOutcome('a\n1', 'b\n1', opts())).toEqual({
      ok: false,
      message: s.noSharedColumn,
      detail: undefined,
    });
  });

  it('describes the result in sentences', async () => {
    const result = await joinOutcome(LEFT, RIGHT, opts({ how: 'left' }));
    if (!result.ok) throw new Error('expected a join');
    expect(describeJoin(result.stats)).toEqual([
      '4 rows in the result; 2 of 3 left rows found a match.',
      'Without a match: 1 left row, 1 right row.',
      '1 key in the right table appears on more than one row, so a left row can match several rows.',
    ]);
  });
});
