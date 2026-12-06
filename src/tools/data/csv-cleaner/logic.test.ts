import { describe, expect, it } from 'vitest';
import { ToolError } from '@/lib/errors';
import { cleanCsv, cleanNumber, splitValue, titleCase } from './logic';
import type { Options } from './options';
import { s } from './strings';

const base: Options = {
  trim: true,
  collapseSpaces: false,
  removeEmptyRows: true,
  removeDuplicates: false,
  dropColumns: '',
  renameColumns: '',
  splitColumn: '',
  splitOn: 'space',
  splitParts: 2,
  textCase: 'keep',
  caseColumns: '',
  numberColumns: '',
  decimalMark: 'dot',
  fillEmpty: '',
  header: true,
  delimiter: 'auto',
};
const clean = (input: string, options: Partial<Options> = {}) =>
  cleanCsv(input, { ...base, ...options });

describe('cleanCsv', () => {
  it('trims values and removes empty rows by default', () => {
    const result = clean('name , city\n Ada , "London" \n,\n  ,  \nLin,Oslo');
    expect(result.output).toBe('name,city\nAda,London\nLin,Oslo');
    expect(result.summary).toBe('2 rows and 2 columns written. 2 empty rows removed.');
  });

  it('keeps everything as written with every step off', () => {
    const input = ' a ,b\n,\n x  y ,z';
    expect(clean(input, { trim: false, removeEmptyRows: false }).output).toBe(input);
  });

  it('collapses repeated spaces and removes duplicate rows', () => {
    const result = clean('a,b\nx   y,1\nx y,1\nx y,2', {
      collapseSpaces: true,
      removeDuplicates: true,
    });
    expect(result.output).toBe('a,b\nx y,1\nx y,2');
    expect(result.summary).toContain('1 duplicate row removed.');
  });

  it('drops and renames columns using the original names or numbers', () => {
    const result = clean('id,first,last,email\n1,Ada,Lovelace,ada@x.org', {
      dropColumns: 'id, 4',
      renameColumns: 'first = Given name\n\nLAST=Family name',
    });
    expect(result.output).toBe('Given name,Family name\nAda,Lovelace');
    expect(result.summary).toBe(
      '1 row and 2 columns written. 2 columns removed. 2 columns renamed.',
    );
  });

  it('splits one column into parts, keeping the remainder in the last', () => {
    const result = clean('name,age\nMary Ann Smith,40\nCher,70', { splitColumn: 'name' });
    expect(result.output).toBe('name_1,name_2,age\nMary,Ann Smith,40\nCher,,70');
    expect(result.summary).toContain('“name” split into 2 columns.');
    expect(
      clean('d\n2026-03-04', { splitColumn: '1', splitOn: 'hyphen', splitParts: 3 }).output,
    ).toBe('d_1,d_2,d_3\n2026,03,04');
  });

  it('changes case in chosen columns, or in all of them', () => {
    const input = 'name,code\nana SOUSA,ab-1\nJOSÉ o’neil,cd-2';
    expect(clean(input, { textCase: 'title', caseColumns: 'name' }).output).toBe(
      'name,code\nAna Sousa,ab-1\nJosé O’neil,cd-2',
    );
    expect(clean(input, { textCase: 'upper' }).output).toBe(
      'name,code\nANA SOUSA,AB-1\nJOSÉ O’NEIL,CD-2',
    );
    const lower = clean(input, { textCase: 'lower', caseColumns: '1' });
    expect(lower.output).toBe('name,code\nana sousa,ab-1\njosé o’neil,cd-2');
    expect(lower.summary).toContain('Case changed in 2 values.');
  });

  it('cleans numbers in either notation and leaves non-numbers alone with a warning', () => {
    const result = clean('item,price\na,"1,240.50"\nb,980\nc,n/a\nd,"1,5"', {
      numberColumns: 'price',
    });
    expect(result.output).toBe('item,price\na,1240.50\nb,980\nc,n/a\nd,"1,5"');
    expect(result.tone).toBe('warn');
    expect(result.summary).toContain('1 number cleaned.');
    expect(result.summary).toContain(s.notNumbers(2, 4));
    expect(
      clean('p\n"1.234,5"\n"-0,75"\n12 000', { numberColumns: 'p', decimalMark: 'comma' }).output,
    ).toBe('p\n1234.5\n-0.75\n12000');
  });

  it('fills empty cells after the other steps', () => {
    expect(clean('a,b,c\n1,,3\n,2', { fillEmpty: 'NA' }).output).toBe('a,b,c\n1,NA,3\nNA,2,NA');
  });

  it('works without a header row, by column number', () => {
    expect(clean('x;1\ny;2', { header: false, dropColumns: '2' }).output).toBe('x\ny');
    expect(() => clean('x;1', { header: false, dropColumns: 'name' })).toThrow(
      /not a column number/,
    );
  });

  it('keeps Unicode, quoted delimiters and a __proto__ column', () => {
    expect(clean('__proto__,名前\n"a, b",😀', { renameColumns: '__proto__ = key' }).output).toBe(
      'key,名前\n"a, b",😀',
    );
  });

  it('explains every refusal', () => {
    expect(() => clean('a,b\n1,2', { renameColumns: 'a to b' })).toThrow(s.renameFormat('a to b'));
    expect(() => clean('a,b\n1,2', { renameColumns: 'a =' })).toThrow(s.renameEmpty('a ='));
    expect(() => clean('a,b\n1,2', { header: false, renameColumns: '1 = x' })).toThrow(
      s.renameNeedsHeader,
    );
    expect(() => clean('a,b\n1,2', { splitColumn: 'a,b' })).toThrow(s.oneColumn('a,b'));
    expect(() => clean('a,b\n1,2', { dropColumns: 'a,b' })).toThrow(s.everyColumnDropped);
    expect(() => clean('a,b\n1,2', { dropColumns: 'c' })).toThrow('There is no column called “c”.');
    expect(() => clean('\n')).toThrow(s.noRows);
    expect(() => clean('a\n"b')).toThrow(ToolError);
  });

  it('cleans a large file', () => {
    const input = 'name,amount\n' + ' Ada  Lovelace ,"1,000.25"\n'.repeat(50_000);
    const result = clean(input, {
      collapseSpaces: true,
      numberColumns: 'amount',
      removeDuplicates: true,
    });
    expect(result.output).toBe('name,amount\nAda Lovelace,1000.25');
    expect(result.summary).toContain('49,999 duplicate rows removed.');
  });
});

describe('helpers', () => {
  it('splitValue pads and keeps the remainder', () => {
    expect(splitValue('a b c', ' ', 2)).toEqual(['a', 'b c']);
    expect(splitValue('a', ' ', 3)).toEqual(['a', '', '']);
    expect(splitValue('', '/', 2)).toEqual(['', '']);
  });

  it('titleCase capitalises after spaces, hyphens, slashes and brackets', () => {
    expect(titleCase('jean-luc PICARD (captain)/uss')).toBe('Jean-Luc Picard (Captain)/Uss');
    expect(titleCase('élodie ömer')).toBe('Élodie Ömer');
  });

  it('cleanNumber copies digits exactly and refuses ambiguous grouping', () => {
    expect(cleanNumber('12345678901234567890.5', 'dot')).toBe('12345678901234567890.5');
    expect(cleanNumber("1'234'567", 'dot')).toBe('1234567');
    expect(cleanNumber('+.5', 'dot')).toBe('0.5');
    expect(cleanNumber('1,23', 'dot')).toBeNull();
    expect(cleanNumber('1.5', 'comma')).toBeNull();
    expect(cleanNumber('12a', 'dot')).toBeNull();
    expect(cleanNumber('-', 'dot')).toBeNull();
  });

  it('cleanNumber removes spaces and apostrophes only in groups of three', () => {
    expect(cleanNumber('1 234 567,89', 'comma')).toBe('1234567.89');
    expect(cleanNumber('12 345.5', 'dot')).toBe('12345.5');
    expect(cleanNumber('12 34', 'dot')).toBeNull();
    expect(cleanNumber("1'5", 'dot')).toBeNull();
    expect(cleanNumber('10 12', 'comma')).toBeNull();
    expect(cleanNumber('1 2345', 'dot')).toBeNull();
  });
});
