import { describe, expect, it } from 'vitest';
import { defaultValues } from '@/lib/fields';
import { MAX_LIST, convert, convertReadout, parseList } from './logic';
import { fields, type Inputs } from './options';

const base: Inputs = { ...defaultValues(fields) };

describe('convert', () => {
  it('converts pixels at the default 16px root', () => {
    expect(convert(24, 'px', 16, 16)).toEqual({ px: 24, rem: 1.5, em: 1.5 });
    expect(convert(1, 'px', 16, 16).rem).toBe(0.0625);
  });

  it('converts rem and em back to pixels', () => {
    expect(convert(1.5, 'rem', 16, 16).px).toBe(24);
    expect(convert(2, 'em', 16, 20)).toEqual({ px: 40, rem: 2.5, em: 2 });
    expect(convert(0.75, 'rem', 20, 10)).toEqual({ px: 15, rem: 0.75, em: 1.5 });
  });

  it('keeps zero and negative values', () => {
    expect(convert(0, 'px', 16, 16)).toEqual({ px: 0, rem: 0, em: 0 });
    expect(convert(-8, 'px', 16, 16).rem).toBe(-0.5);
  });

  it('refuses a zero root or parent size', () => {
    expect(() => convert(1, 'px', 0, 16)).toThrow('The root font size must be greater than zero.');
    expect(() => convert(1, 'px', 16, -1)).toThrow('The root font size must be greater than zero.');
    expect(() => convert(Number.NaN, 'px', 16, 16)).toThrow('Every value must be a number.');
  });
});

describe('parseList', () => {
  it('splits on commas, spaces, semicolons and lines', () => {
    expect(parseList('4, 8;12\n16  20', 'px').map((item) => item.value)).toEqual([
      4, 8, 12, 16, 20,
    ]);
  });

  it('honours a unit written on a value', () => {
    expect(parseList('24 1.5rem 2EM 10px', 'px')).toEqual([
      { value: 24, unit: 'px' },
      { value: 1.5, unit: 'rem' },
      { value: 2, unit: 'em' },
      { value: 10, unit: 'px' },
    ]);
  });

  it('reads decimals, signs and exponents', () => {
    expect(parseList('.5 -2 +3 1e2 4.', 'rem').map((item) => item.value)).toEqual([
      0.5, -2, 3, 100, 4,
    ]);
  });

  it('treats an empty or blank list as empty', () => {
    expect(parseList('', 'px')).toEqual([]);
    expect(parseList('  \n\t ', 'px')).toEqual([]);
  });

  it('names the value it cannot read', () => {
    expect(() => parseList('4, eight', 'px')).toThrow('“eight” is not a number.');
    expect(() => parseList('12pt', 'px')).toThrow('“12pt” is not a number.');
    expect(() => parseList('１６', 'px')).toThrow('“１６” is not a number.');
    expect(() => parseList('1e999', 'px')).toThrow('“1e999” is not a number.');
  });

  it('caps the list length', () => {
    expect(parseList(Array(MAX_LIST).fill('1').join(' '), 'px')).toHaveLength(MAX_LIST);
    expect(() =>
      parseList(
        Array(MAX_LIST + 1)
          .fill('1')
          .join(' '),
        'px',
      ),
    ).toThrow(`up to ${MAX_LIST} values`);
  });
});

describe('convertReadout', () => {
  it('summarises the main value', () => {
    expect(convertReadout(base).summary?.text).toBe('24px = 1.5rem = 1.5em');
  });

  it('tabulates the list with per-value units', () => {
    const readout = convertReadout({ ...base, list: '8 1rem 3em', parent: 20 });
    const table = readout.sections.find((section) => section.kind === 'table');
    expect(table).toMatchObject({
      rows: [
        ['8', '0.5', '0.4'],
        ['16', '1', '0.8'],
        ['60', '3.75', '3'],
      ],
    });
  });

  it('omits the table for an empty list, and explains em when the sizes differ', () => {
    const empty = convertReadout({ ...base, list: '' });
    expect(empty.sections.some((section) => section.kind === 'table')).toBe(false);
    expect(empty.sections.some((section) => section.kind === 'note')).toBe(false);
    const differ = convertReadout({ ...base, parent: 12 });
    expect(differ.sections.some((section) => section.kind === 'note')).toBe(true);
  });

  it('rounds to four decimals', () => {
    expect(convertReadout({ ...base, value: 1, list: '', root: 3 }).summary?.text).toBe(
      '1px = 0.3333rem = 0.0625em',
    );
  });
});
