import { describe, expect, it } from 'vitest';
import { asciiReadout, asciiTable, searchAscii } from './logic';

const codes = (query: string) => searchAscii(query).map((row) => row.code);

describe('the table', () => {
  const rows = asciiTable();

  it('has all 128 codes in order with consistent notations', () => {
    expect(rows).toHaveLength(128);
    rows.forEach((row, index) => {
      expect(row.code).toBe(index);
      expect(Number.parseInt(row.hex, 16)).toBe(index);
      expect(Number.parseInt(row.oct, 8)).toBe(index);
      expect(Number.parseInt(row.bin, 2)).toBe(index);
      expect(row.name).not.toBe('');
    });
    expect(rows.filter((row) => row.control)).toHaveLength(33);
  });

  it('describes known rows correctly', () => {
    expect(rows[65]).toMatchObject({ hex: '41', oct: '101', bin: '01000001', char: 'A' });
    expect(rows[65]?.name).toBe('Capital letter A');
    expect(rows[10]).toMatchObject({
      char: 'LF',
      name: 'Line feed (new line), control code (^J, \\n)',
    });
    expect(rows[0]?.name).toBe('Null, control code (^@, \\0)');
    expect(rows[127]).toMatchObject({ char: 'DEL', name: 'Delete, control code (^?)' });
    expect(rows[32]).toMatchObject({ char: '(space)', name: 'Space' });
    expect(rows[126]?.name).toBe('Tilde');
    expect(rows[92]?.name).toBe('Backslash (reverse solidus)');
    expect(rows[64]?.name).toBe('At sign');
  });
});

describe('search', () => {
  it('shows everything for an empty query', () => {
    expect(codes('')).toHaveLength(128);
    expect(codes('   ')).toHaveLength(128);
  });

  it('finds a typed character, including a space, and the code with that number', () => {
    expect(codes('A')).toEqual([65]);
    expect(codes(' ')).toEqual([32]);
    expect(codes('7')).toEqual([7, 55]);
  });

  it('finds numbers in every base', () => {
    expect(codes('0x41')).toEqual([65]);
    expect(codes('41')).toEqual([41, 65]);
    expect(codes('101')).toEqual([65, 101]);
    expect(codes('01000001')).toEqual([65]);
    expect(codes('\\x7f')).toEqual([127]);
  });

  it('finds control codes by abbreviation and notation', () => {
    expect(codes('lf')).toEqual([10]);
    expect(codes('^C')).toEqual([3]);
    expect(codes('\\n')).toEqual([10]);
    expect(codes('esc')).toEqual([16, 27]);
    expect(codes('del')).toEqual([127]);
  });

  it('finds by part of a name', () => {
    expect(codes('tab')).toEqual([9, 11]);
    expect(codes('bracket')).toEqual([91, 93, 123, 125]);
    expect(codes('small letter z')).toEqual([122]);
  });

  it('finds nothing outside ASCII', () => {
    expect(codes('é')).toEqual([]);
    expect(codes('200')).toEqual([]);
    expect(codes('😀')).toEqual([]);
  });
});

describe('readout', () => {
  it('summarises the result', () => {
    expect(asciiReadout('').summary?.text).toMatch(/All 128 ASCII codes/);
    expect(asciiReadout('tab').summary?.text).toBe('2 codes match “tab”.');
    expect(asciiReadout('A').summary?.text).toBe('1 code matches “A”.');
    const none = asciiReadout('é');
    expect(none.summary).toEqual({
      tone: 'warn',
      text: 'Nothing in ASCII matches “é”. ASCII covers codes 0 to 127 only; accented letters and emoji are beyond it.',
    });
    expect(none.sections).toEqual([]);
  });

  it('lays out one table row per match', () => {
    const section = asciiReadout('A').sections[0];
    expect(section?.kind === 'table' && section.rows).toEqual([
      ['65', '41', '101', '01000001', 'A', 'Capital letter A'],
    ]);
  });
});
