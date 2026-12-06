import { describe, expect, it } from 'vitest';
import { csvBlob, csvFileName, guardCell, toCsv, toTsv } from './table';

const schedule = {
  columns: ['Year', 'Interest', 'Balance'],
  rows: [
    ['1', '15,961.24', '245,207.75'],
    ['2', '15,640.31', '240,094.46'],
  ],
};

describe('toTsv', () => {
  it('puts the header first and one row on each line, cells split by tabs', () => {
    expect(toTsv(schedule)).toBe(
      'Year\tInterest\tBalance\n1\t15,961.24\t245,207.75\n2\t15,640.31\t240,094.46',
    );
  });

  it('keeps a cell in its column when the cell holds a tab or a line break', () => {
    const text = toTsv({ columns: ['Note'], rows: [['one\ttwo\r\nthree']] });
    expect(text.split('\n')).toEqual(['Note', 'one two three']);
  });

  it('is only the header for a table with no rows', () => {
    expect(toTsv({ columns: ['A', 'B'], rows: [] })).toBe('A\tB');
  });
});

describe('toCsv', () => {
  it('quotes cells that hold a comma, and ends every line with CRLF', () => {
    expect(toCsv(schedule)).toBe(
      'Year,Interest,Balance\r\n1,"15,961.24","245,207.75"\r\n2,"15,640.31","240,094.46"\r\n',
    );
  });

  it('doubles a quote inside a quoted cell and keeps a line break inside it', () => {
    expect(toCsv({ columns: ['Said'], rows: [['He said "no"'], ['two\nlines']] })).toBe(
      'Said\r\n"He said ""no"""\r\n"two\nlines"\r\n',
    );
  });

  it('quotes a cell with a space at either end, which a reader would otherwise trim', () => {
    expect(toCsv({ columns: ['A'], rows: [[' padded ']] })).toBe('A\r\n" padded "\r\n');
  });

  it('writes an empty cell as nothing', () => {
    expect(toCsv({ columns: ['A', 'B'], rows: [['', 'x']] })).toBe('A,B\r\n,x\r\n');
  });
});

describe('guardCell', () => {
  it('leaves numbers as they are, signed or not, with a unit or a currency sign', () => {
    for (const cell of ['12', '-12.50', '+3%', '-1,204.00', '-3 days', '+5 kg', '-$5.00', '−4']) {
      expect(guardCell(cell), cell).toBe(cell);
    }
  });

  it('leaves ordinary text as it is', () => {
    for (const cell of ['Total', 'a=b', 'user@example.com', 'x - y', '']) {
      expect(guardCell(cell), cell).toBe(cell);
    }
  });

  it('marks as text anything a spreadsheet would run as a formula', () => {
    expect(guardCell('=SUM(A1:A9)')).toBe("'=SUM(A1:A9)");
    expect(guardCell("=cmd|' /C calc'!A0")).toBe("'=cmd|' /C calc'!A0");
    expect(guardCell('@SUM(1+1)')).toBe("'@SUM(1+1)");
    expect(guardCell('+A1')).toBe("'+A1");
    expect(guardCell("-2+3+cmd|' /C calc'!A0")).toBe("'-2+3+cmd|' /C calc'!A0");
    expect(guardCell('-A1')).toBe("'-A1");
    expect(guardCell('\t=1+1')).toBe("'\t=1+1");
  });

  it('is applied to copied tables and to saved ones', () => {
    const table = { columns: ['Name'], rows: [['=HYPERLINK("http://x")']] };
    expect(toTsv(table)).toBe('Name\n\'=HYPERLINK("http://x")');
    expect(toCsv(table)).toBe('Name\r\n"\'=HYPERLINK(""http://x"")"\r\n');
  });
});

describe('csvBlob', () => {
  it('is a CSV file that starts with a byte-order mark, so a spreadsheet reads € correctly', async () => {
    const blob = csvBlob({ columns: ['Price'], rows: [['€5']] });
    expect(blob.type).toBe('text/csv;charset=utf-8');
    const bytes = new Uint8Array(await blob.arrayBuffer());
    expect([...bytes.slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
    expect(new TextDecoder().decode(bytes.slice(3))).toBe('Price\r\n€5\r\n');
  });
});

describe('csvFileName', () => {
  it('is made from the title of the table', () => {
    expect(csvFileName('Year by year')).toBe('year-by-year.csv');
    expect(csvFileName('  Größen & Maße (cm) ')).toBe('größen-maße-cm.csv');
  });

  it('falls back to a plain name when the title gives nothing', () => {
    expect(csvFileName()).toBe('table.csv');
    expect(csvFileName('***')).toBe('table.csv');
  });

  it('never carries a path or a character a file system refuses', () => {
    expect(csvFileName('../../etc/passwd: "x" <y>|?*')).toBe('etc-passwd-x-y.csv');
  });

  it('keeps a very long title to a length a file system takes', () => {
    expect(csvFileName('word '.repeat(80)).length).toBeLessThanOrEqual(64);
    expect(csvFileName('word '.repeat(80))).not.toMatch(/-\.csv$/);
  });
});
