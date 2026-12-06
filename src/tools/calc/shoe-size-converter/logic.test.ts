import { describe, expect, it } from 'vitest';
import {
  convertShoe,
  eu,
  footLength,
  half,
  shoeReadout,
  showUk,
  showUs,
  sizesFor,
  ukAdult,
} from './logic';
import type { Group, Options, System } from './options';

const base: Options = { group: 'men', system: 'us', size: 9, bigKids: false };
const convert = (values: Partial<Options>) => convertShoe({ ...base, ...values });

describe('the size model', () => {
  it('follows the barleycorn and Paris point definitions', () => {
    // A last of exactly 11 inches is UK adult 8; a last of 28 cm is EU 42.
    expect(ukAdult(11 * 2.54 - 1)).toBeCloseTo(8, 12);
    expect(eu(27)).toBe(42);
    // One UK size is a third of an inch; one EU size two thirds of a centimetre.
    expect(ukAdult(20) - ukAdult(20 - 2.54 / 3)).toBeCloseTo(1, 12);
    expect(eu(20) - eu(20 - 2 / 3)).toBeCloseTo(1, 12);
  });

  it('gives the familiar men’s equivalents', () => {
    const sizes = convert({});
    expect(half(sizes.uk)).toBe(8);
    expect(half(sizes.eu)).toBe(42);
    expect(half(sizes.footCm)).toBe(27);
  });

  it('puts women’s US sizes two above UK', () => {
    const sizes = convert({ group: 'women', size: 8 });
    expect(sizes.uk).toBeCloseTo(6, 12);
    expect(half(sizes.eu)).toBe(39.5);
  });

  it('runs kids sizes on their own scale and into the big kids scale', () => {
    const child = convert({ group: 'kids', size: 10.5 });
    expect(child.uk).toBeCloseTo(10, 12);
    expect(half(child.eu)).toBe(28);
    expect(showUs(child.us, 'kids')).toBe('10.5C');
    const big = convert({ group: 'kids', size: 1, bigKids: true });
    expect(showUs(big.us, 'kids')).toBe('1Y');
    expect(showUk(big.uk, 'kids')).toBe('13.5');
    const bigger = convert({ group: 'kids', size: 3, bigKids: true });
    expect(showUk(bigger.uk, 'kids')).toBe('2.5 (big kids)');
    // UK 1 for big kids is the same foot as UK kids 14 would be.
    expect(footLength('uk', 1, 'kids', true)).toBeCloseTo(footLength('uk', 14, 'kids', false), 12);
  });

  it('round-trips every system for every group', () => {
    const cases: [Group, System, number][] = [
      ['men', 'us', 10.5],
      ['men', 'uk', 7],
      ['men', 'eu', 44],
      ['men', 'jp', 28],
      ['men', 'inches', 10.6],
      ['women', 'us', 6.5],
      ['women', 'eu', 37],
      ['kids', 'us', 7],
      ['kids', 'uk', 12],
      ['kids', 'eu', 30],
    ];
    for (const [group, system, size] of cases) {
      const foot = footLength(system, size, group);
      const sizes = sizesFor(foot, group);
      const back =
        system === 'us'
          ? sizes.us
          : system === 'uk'
            ? sizes.uk
            : system === 'eu'
              ? sizes.eu
              : system === 'jp'
                ? sizes.footCm
                : sizes.footCm / 2.54;
      expect(back, `${group} ${system} ${size}`).toBeCloseTo(size, 12);
    }
  });

  it('rounds to half sizes', () => {
    expect(half(8.24)).toBe(8);
    expect(half(8.26)).toBe(8.5);
    expect(half(8.76)).toBe(9);
  });
});

describe('limits', () => {
  it('refuses sizes outside the chart', () => {
    expect(() => convert({ size: 30 })).toThrow(
      'outside this chart, which covers feet from 20.5 to 35 cm',
    );
    expect(() => convert({ system: 'eu', size: 20 })).toThrow('outside this chart');
    expect(() => convert({ group: 'kids', system: 'jp', size: 5 })).toThrow('from 9.5 to 26 cm');
    expect(() => convert({ size: 0 })).toThrow('outside this chart');
    expect(() => convert({ size: Number.NaN })).toThrow('Enter a size.');
  });

  it('accepts the edges of each chart', () => {
    expect(convert({ system: 'jp', size: 20.5 }).footCm).toBe(20.5);
    expect(convert({ system: 'jp', size: 35 }).footCm).toBe(35);
    expect(convert({ group: 'kids', system: 'jp', size: 9.5 }).footCm).toBe(9.5);
  });
});

describe('shoeReadout', () => {
  it('summarises and lists every system', () => {
    const readout = shoeReadout(base);
    expect(readout.summary?.text).toBe('US men 9 fits a foot about 27 cm long.');
    const stats = readout.sections[0];
    expect(stats?.kind === 'stats' && stats.stats.map((stat) => stat.value)).toEqual([
      '9',
      '8',
      '42',
      '27',
    ]);
    const table = readout.sections[1];
    expect(table?.kind === 'table' && table.rows.map((row) => row[0])).toEqual([
      'US men',
      'UK',
      'EU',
      'JP (cm)',
      'Mondopoint (mm)',
      'Foot length (in)',
    ]);
  });

  it('includes a chart for the group, with big kids sizes for kids', () => {
    const kids = shoeReadout({ ...base, group: 'kids', size: 10 });
    const chart = kids.sections[2];
    expect(chart?.kind === 'table' && chart.title).toBe('Size chart, kids');
    const firstColumn = chart?.kind === 'table' ? chart.rows.map((row) => row[0]) : [];
    expect(firstColumn[0]).toBe('4C');
    expect(firstColumn.at(-1)).toBe('7Y');
    const men = shoeReadout(base).sections[2];
    expect(men?.kind === 'table' && men.rows.length).toBe(11);
  });

  it('names big kids input in the summary', () => {
    const readout = shoeReadout({ ...base, group: 'kids', size: 2, bigKids: true });
    expect(readout.summary?.text).toMatch(/^US kids 2Y fits a foot about/);
    const uk = shoeReadout({ ...base, group: 'kids', system: 'uk', size: 2, bigKids: true });
    expect(uk.summary?.text).toMatch(/^UK 2 \(big kids\) fits/);
  });
});
