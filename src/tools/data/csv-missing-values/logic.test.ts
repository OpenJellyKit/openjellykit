import { describe, expect, it } from 'vitest';
import {
  findMissing,
  inspectMissing,
  isMissing,
  missingReadout,
  type MissingOptions,
} from './logic';

const base: MissingOptions = {
  delimiter: 'auto',
  header: true,
  blankIsEmpty: true,
  placeholders: false,
};

const csv = ['id,name,email', '1,Ada,', '2,,b@example.com', '3,Zoë 😀,c@example.com', '4,  ,'].join(
  '\n',
);

describe('findMissing', () => {
  it('counts empty cells per column with spreadsheet row numbers (a known answer)', async () => {
    const facts = await findMissing(csv, base);
    expect(facts.rows).toBe(4);
    expect(facts.cells).toBe(12);
    expect(facts.emptyCells).toBe(4);
    expect(facts.completeRows).toBe(1);
    expect(facts.columns).toEqual([
      { name: 'id', empty: 0, firstRows: [] },
      { name: 'name', empty: 2, firstRows: [3, 5] },
      { name: 'email', empty: 2, firstRows: [2, 5] },
    ]);
  });

  it('can count cells of spaces as filled', async () => {
    const facts = await findMissing(csv, { ...base, blankIsEmpty: false });
    expect(facts.emptyCells).toBe(3);
  });

  it('can count placeholders as missing', async () => {
    const text = 'a,b\nN/A,null\n-,ok\n NaN ,?';
    expect((await findMissing(text, base)).emptyCells).toBe(0);
    expect((await findMissing(text, { ...base, placeholders: true })).emptyCells).toBe(5);
  });

  it('numbers rows from 1 without a header', async () => {
    const facts = await findMissing('1,\n,2', { ...base, header: false });
    expect(facts.columns.map((column) => column.firstRows)).toEqual([[2], [1]]);
  });

  it('counts the fields a short row lacks', async () => {
    const facts = await findMissing('a,b,c\n1\n1,2,3', base);
    expect(facts.emptyCells).toBe(2);
    expect(facts.ragged).toBe(1);
  });

  it('splits the file into sections', async () => {
    const lines = ['k,v', ...Array.from({ length: 100 }, (_, i) => (i < 10 ? '1,' : '1,x'))];
    const facts = await findMissing(lines.join('\n'), { ...base, header: true });
    expect(facts.sections).toHaveLength(10);
    expect(facts.sections[0]).toEqual({ from: 2, to: 11, empty: 10 });
    expect(facts.sections[9]).toEqual({ from: 92, to: 101, empty: 0 });
  });

  it('lists five rows per column at most', async () => {
    const lines = ['a,b', ...Array.from({ length: 50 }, () => '1,')];
    const readout = missingReadout(await findMissing(lines.join('\n'), base));
    const table = readout.sections.find((section) => section.kind === 'table');
    expect(table?.kind === 'table' && table.rows[1]).toEqual([
      'b',
      '50',
      '100%',
      '2, 3, 4, 5, 6 and 45 more',
    ]);
  });

  it('refuses a header with no rows, and empty input', async () => {
    await expect(findMissing('a,b', base)).rejects.toThrow(
      'The file has a header but no rows below it.',
    );
    await expect(findMissing('', base)).rejects.toThrow('There is no CSV to read.');
  });

  it('handles a large file', async () => {
    const lines = [
      'a,b,c',
      ...Array.from({ length: 100000 }, (_, i) => `${i},${i % 3 ? 'x' : ''},y`),
    ];
    const facts = await findMissing(lines.join('\n'), base);
    expect(facts.columns[1]?.empty).toBe(33334);
  });
});

describe('missingReadout', () => {
  it('says that skipped blank lines are not counted in row numbers', async () => {
    const text = 'a,b\n1,\n\n3,';
    const facts = await findMissing(text, base);
    // The gap on the file's fourth line is the second record, so it is reported as row 3.
    expect(facts.columns[1]?.firstRows).toEqual([2, 3]);
    const notes = missingReadout(facts).sections.filter((section) => section.kind === 'note');
    expect(notes.some((note) => note.kind === 'note' && /blank lines/i.test(note.text))).toBe(true);
  });

  it('summarises a file with gaps', async () => {
    const readout = await inspectMissing(csv, base);
    expect(readout.summary).toEqual({ tone: 'warn', text: '4 empty cells in 2 of 3 columns.' });
    const stats = readout.sections[0];
    expect(stats?.kind === 'stats' && stats.stats.map((stat) => stat.value)).toEqual([
      '4',
      '66.7%',
      '4',
      '3',
      '1',
    ]);
  });

  it('says so when nothing is missing', async () => {
    const readout = await inspectMissing('a\n1\n2', base);
    expect(readout.summary).toEqual({ tone: 'ok', text: 'No empty cells in 2 rows.' });
    expect(
      readout.sections.some(
        (section) => section.kind === 'table' && section.title === 'Through the file',
      ),
    ).toBe(false);
  });

  it('notes when a wide file is cut short', async () => {
    const header = Array.from({ length: 310 }, (_, i) => `c${i}`).join(',');
    const readout = await inspectMissing(`${header}\n${','.repeat(309)}`, base);
    expect(
      readout.sections.some(
        (section) =>
          section.kind === 'note' && section.text.startsWith('The table lists the first 300'),
      ),
    ).toBe(true);
  });
});

describe('isMissing', () => {
  it('treats only true blanks as missing by default', () => {
    const options = { blankIsEmpty: true, placeholders: false };
    expect(isMissing('', options)).toBe(true);
    expect(isMissing(' \t', options)).toBe(true);
    expect(isMissing('0', options)).toBe(false);
    expect(isMissing('NA', { ...options, placeholders: true })).toBe(true);
    expect(isMissing('NAN', { ...options, placeholders: true })).toBe(true);
    expect(isMissing('nana', { ...options, placeholders: true })).toBe(false);
  });
});
