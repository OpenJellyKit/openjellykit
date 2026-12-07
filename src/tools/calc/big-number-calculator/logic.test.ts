import Decimal from 'decimal.js';
import { describe, expect, it } from 'vitest';
import { defaultValues } from '@/lib/fields';
import { calculate, compute, parseBig, scientific, sqrtRounded, type Outcome } from './logic';
import { fields, type Inputs } from './options';

const base = defaultValues(fields);
const run = (inputs: Partial<Inputs>) => calculate({ ...base, ...inputs });
const full = (inputs: Partial<Inputs>) => {
  const section = run(inputs).sections.find((x) => x.kind === 'code');
  return section?.kind === 'code' ? section.text : '';
};
const value = (outcome: Outcome) => (outcome.kind === 'value' ? outcome.value.toFixed() : '');
const op = (operation: Inputs['operation'], a: string, b = '0', precision = 50) =>
  compute(operation, parseBig(a, 'a'), parseBig(b, 'b'), precision);

describe('parseBig', () => {
  it('reads numbers as typed', () => {
    expect(parseBig('12_345 678', 'a').toFixed()).toBe('12345678');
    expect(parseBig('−1.5e-3', 'a').toFixed()).toBe('-0.0015');
    expect(parseBig('+.5', 'a').toFixed()).toBe('0.5');
    expect(parseBig('7.', 'a').toFixed()).toBe('7');
    expect(parseBig('-0', 'a').toFixed()).toBe('0');
    expect(parseBig('1E3', 'a').toFixed()).toBe('1000');
  });

  it('refuses what it cannot read, and what is too big', () => {
    expect(() => parseBig('', 'First number (a)')).toThrow('First number (a) is empty.');
    for (const bad of [
      'abc',
      '1,000',
      '1.2.3',
      '0x10',
      'Infinity',
      'NaN',
      '٣',
      '5 🍕',
      '1e',
      '--1',
    ]) {
      expect(() => parseBig(bad, 'a')).toThrow('a is not a number this tool can read.');
    }
    expect(() => parseBig('1'.repeat(10_001), 'a')).toThrow(
      'a has more than 10,000 significant digits.',
    );
    expect(parseBig('1'.repeat(10_000), 'a').sd()).toBe(10_000);
    expect(() => parseBig(`1${'0'.repeat(10_010)}`, 'a')).toThrow('too large or too small');
    expect(() => parseBig('1e10001', 'a')).toThrow('a is too large or too small');
    expect(() => parseBig('1e-10001', 'a')).toThrow('a is too large or too small');
    expect(() => parseBig('1e99999999999999', 'a')).toThrow('too large or too small');
    expect(parseBig('1e-10000', 'a').e).toBe(-10_000);
  });
});

describe('compute', () => {
  it('adds, subtracts and multiplies exactly', () => {
    expect(value(op('add', '0.1', '0.2'))).toBe('0.3');
    expect(value(op('add', '1e10000', '1e-10000')).length).toBe(20_002);
    expect(value(op('subtract', '1', '0.000000000000000000000000000001'))).toBe(
      `0.${'9'.repeat(30)}`,
    );
    expect(
      value(
        op('multiply', '123456789012345678901234567890.0123456789', '98765432109876543210.98765'),
      ),
    ).toBe('12193263113702179522618502739906726337189316133197.683328478765585');
    const nines = op('multiply', '9'.repeat(10_000), '9'.repeat(10_000));
    expect(nines.kind === 'value' && nines.value.sd()).toBe(20_000);
  });

  it('divides to the precision asked for, and knows when it is exact', () => {
    expect(op('divide', '1', '7')).toMatchObject({ exact: false, precision: 50 });
    expect(value(op('divide', '1', '7'))).toBe(
      '0.14285714285714285714285714285714285714285714285714',
    );
    expect(value(op('divide', '10', '3', 5))).toBe('3.3333');
    expect(value(op('divide', '2', '3', 5))).toBe('0.66667');
    expect(op('divide', '1', '8')).toMatchObject({ exact: true });
    expect(value(op('divide', '1', '8'))).toBe('0.125');
    expect(op('divide', '1', '3', 9999)).toMatchObject({ precision: 300 });
    expect(() => op('divide', '1', '0')).toThrow('Cannot divide by zero.');
  });

  it('divides whole numbers with a remainder that has the sign of a', () => {
    const check = (a: string, b: string, q: string, r: string) => {
      const outcome = op('divmod', a, b);
      expect(
        outcome.kind === 'divmod' && [outcome.quotient.toFixed(), outcome.remainder.toFixed()],
      ).toEqual([q, r]);
    };
    check('17', '5', '3', '2');
    check('-7', '2', '-3', '-1');
    check('7', '-2', '-3', '1');
    check('7.5', '2', '3', '1.5');
    check(
      `1${'0'.repeat(100)}`,
      '7',
      '1428571428571428571428571428571428571428571428571428571428571428571428571428571428571428571428571428',
      '4',
    );
    expect(() => op('divmod', '1', '0')).toThrow('Cannot divide by zero.');
  });

  it('takes square roots, correctly rounded', () => {
    expect(value(op('sqrt', '2'))).toBe('1.4142135623730950488016887242096980785696718753769');
    expect(op('sqrt', '2')).toMatchObject({ exact: false });
    expect(op('sqrt', '144')).toMatchObject({ exact: true });
    expect(value(op('sqrt', '144'))).toBe('12');
    expect(value(op('sqrt', '2.25'))).toBe('1.5');
    expect(value(op('sqrt', '0.000001'))).toBe('0.001');
    expect(value(op('sqrt', '1e-9999', '0', 3))).toBe(`0.${'0'.repeat(4999)}316`);
    expect(value(op('sqrt', '0'))).toBe('0');
    // Half up: √(1.5625) is 1.25 exactly, which rounds to 1.3 at two digits.
    expect(value(op('sqrt', '1.5625', '0', 2))).toBe('1.3');
    expect(() => op('sqrt', '-4')).toThrow('Negative numbers have no real square root.');
  });

  it('agrees with squaring for many values', () => {
    for (const text of ['3', '10', '99', '0.5', '12345.6789', '7'.repeat(300)]) {
      const root = sqrtRounded(parseBig(text, 'a'), 40).value;
      const low = root.minus(root.times('1e-39'));
      const high = root.plus(root.times('1e-39'));
      expect(low.times(low).lte(parseBig(text, 'a'))).toBe(true);
      expect(high.times(high).gte(parseBig(text, 'a'))).toBe(true);
    }
  });

  it('finishes the slowest square roots quickly', () => {
    const start = performance.now();
    expect(value(op('sqrt', '9'.repeat(10_000), '0', 300)).startsWith('1')).toBe(true);
    op('sqrt', `0.${'9'.repeat(9_999)}`, '0', 300);
    op('power', '7'.repeat(10_000), '0.37', 300);
    op('power', '123456789.123456789', '-1234.5678', 300);
    op('divide', '7'.repeat(10_000), '3'.repeat(9_999), 300);
    expect(performance.now() - start).toBeLessThan(500);
  });

  it('raises to powers', () => {
    const two = op('power', '2', '1000');
    expect(two).toMatchObject({ exact: true });
    const text = value(two);
    expect([text.length, text.slice(0, 20), text.slice(-10)]).toEqual([
      302,
      '10715086071862673209',
      '5668069376',
    ]);
    expect(value(op('power', '1.1', '2'))).toBe('1.21');
    expect(value(op('power', '-2', '3'))).toBe('-8');
    expect(value(op('power', '2', '-3'))).toBe('0.125');
    expect(value(op('power', '2', '0.5', 60))).toBe(
      '1.41421356237309504880168872420969807856967187537694807317668',
    );
    expect(value(op('power', '0', '5'))).toBe('0');
    expect(value(op('power', '5', '0'))).toBe('1');
    expect(value(op('power', '1', '1e9000'))).toBe('1');
  });

  it('refuses powers that are undefined or too large', () => {
    expect(() => op('power', '0', '-1')).toThrow('Zero to a negative power is undefined');
    expect(() => op('power', '-8', '0.5')).toThrow('A negative number to a fractional power');
    expect(() => op('power', '2', '40000')).toThrow('more than 10,000 digits');
    expect(() => op('power', '10', '-20000')).toThrow('more than 10,000 digits');
    expect(() => op('power', '1.5', '1e100')).toThrow('more than 10,000 digits');
    expect(() => op('power', '1.0000000001', '1000000000000000')).toThrow(
      'more than 10,000 digits',
    );
    expect(() => op('power', `1.${'0'.repeat(60)}1`, '1e70')).toThrow('more than 10,000 digits');
    expect(() => op('power', `1.${'0'.repeat(60)}1`, '1000000.5')).not.toThrow();
    expect(() => op('power', '1.25', '9000')).toThrow('more than 10,000 digits');
  });

  it('allows a power whose result has exactly 10,000 digits', () => {
    const tenThousandDigits = '7'.repeat(10_000);
    expect(value(op('power', tenThousandDigits, '1'))).toBe(tenThousandDigits);
    expect(value(op('power', '5e4999', '2'))).toHaveLength(10_000);
    expect(value(op('power', '0.1', '10000'))).toBe(`0.${'0'.repeat(9999)}1`);
    expect(() => op('power', '10', '10000')).toThrow('more than 10,000 digits');
    expect(() => op('power', '5e5000', '2')).toThrow('more than 10,000 digits');
  });
});

describe('calculate', () => {
  it('shows the default product exactly', () => {
    const readout = run({});
    expect(readout.summary?.text).toBe('1.219326311 × 10⁴⁹, exact.');
    expect(full({})).toBe('12193263113702179522618502739906726337189316133197.683328478765585');
    const rows = readout.sections.find((section) => section.kind === 'rows');
    expect(rows?.kind === 'rows' && rows.rows.map((row) => row.value)).toEqual([
      '65',
      '50',
      '15',
      '1.2193263113702179522618502739906726337189316133197683328478765585e+49',
    ]);
  });

  it('says when a result is rounded', () => {
    const readout = run({ a: '1', b: '3', operation: 'divide', precision: 20 });
    expect(readout.summary?.text).toBe('≈ 0.3333333333, rounded to 20 significant digits.');
    expect(full({ a: '1', b: '3', operation: 'divide', precision: 20 })).toBe(
      '0.33333333333333333333',
    );
  });

  it('shows the quotient and remainder', () => {
    const readout = run({ a: '-7', b: '2', operation: 'divmod' });
    expect(readout.summary?.text).toBe('Quotient -3, remainder -1.');
  });

  it('ignores b for a square root', () => {
    expect(full({ a: '16', b: 'not a number', operation: 'sqrt' })).toBe('4');
  });
});

describe('scientific', () => {
  it('keeps short numbers plain and long ones in powers of ten', () => {
    expect(scientific(parseBig('12345', 'a'))).toBe('12345');
    expect(scientific(parseBig('0.001', 'a'))).toBe('0.001');
    expect(scientific(parseBig('1e100', 'a'))).toBe('1 × 10¹⁰⁰');
    expect(scientific(parseBig('-1.23456789012e-50', 'a'))).toBe('-1.23456789 × 10⁻⁵⁰');
    expect(scientific(parseBig('0', 'a'))).toBe('0');
  });
});

describe('BigInt decimal accuracy vs decimal.js oracle', () => {
  const exactOracle = Decimal.clone({
    precision: 1e6,
    rounding: Decimal.ROUND_HALF_UP,
    toExpPos: 9e15,
    toExpNeg: -9e15,
    maxE: 9e15,
    minE: -9e15,
  });

  it('matches decimal.js on fractional and negative powers up to 300 digits', () => {
    const cases: Array<[string, string, number]> = [
      ['2', '0.5', 100],
      ['3', '1.23456789', 80],
      ['0.001', '0.37', 80],
      ['10', '-3.5', 60],
      ['2', '-100', 80],
      ['-2', '-3', 50],
      ['-2', '-4', 50],
      ['-3', '-5', 50],
      ['123456789.123456789', '-1234.5678', 300],
      ['7'.repeat(10_000), '0.37', 300],
      [`1.${'0'.repeat(60)}1`, '1000000.5', 300],
      ['0.9999999', '100000.5', 120],
      ['1.000001', '-50000.25', 120],
      ['0.5', '-100.5', 100],
      ['9.999999999', '0.1', 150],
    ];
    for (const [a, b, prec] of cases) {
      const Rounded = exactOracle.clone({ precision: prec });
      const expected = new exactOracle(new Rounded(a).pow(new Rounded(b))).toFixed();
      expect(value(op('power', a, b, prec)), `${a}^${b} @ ${prec}`).toBe(expected);
    }
  });

  it('matches decimal.js on division rounding and negative values', () => {
    const cases: Array<[string, string, number]> = [
      ['1', '2', 1],
      ['-1', '2', 1],
      ['5', '2', 1],
      ['-5', '2', 1],
      ['-2', '3', 5],
      ['1e500', '3', 50],
      ['1e-500', '7', 50],
      ['7'.repeat(10_000), '3'.repeat(9_999), 300],
      ['1000000', '8', 50],
    ];
    for (const [a, b, prec] of cases) {
      const Rounded = exactOracle.clone({ precision: prec });
      const expected = new exactOracle(new Rounded(a).div(new Rounded(b))).toFixed();
      expect(value(op('divide', a, b, prec)), `${a}/${b} @ ${prec}`).toBe(expected);
    }
  });

  it('handles unit bases and cancellation edge cases', () => {
    expect(value(op('add', '123.456', '-123.456'))).toBe('0');
    expect(value(op('subtract', '0.5', '0.5'))).toBe('0');
    expect(value(op('power', '-1', '1000'))).toBe('1');
    expect(value(op('power', '-1', '1001'))).toBe('-1');
    expect(value(op('power', '1', '-5000.5'))).toBe('1');
    expect(value(op('power', '-1', '-3'))).toBe('-1');
    expect(value(op('power', '-1', '-4'))).toBe('1');
  });

  it('rounds exact .5 midpoints half-up on fractional powers', () => {
    expect(value(op('power', '2.25', '0.5', 1))).toBe('2');
    expect(value(op('power', '6.25', '0.5', 1))).toBe('3');
    expect(value(op('power', '1.5625', '0.5', 2))).toBe('1.3');
    expect(value(op('power', '12.25', '0.5', 1))).toBe('4');
  });

  it('rejects oversized digit strings before BigInt conversion', () => {
    const start = performance.now();
    expect(() => parseBig('9'.repeat(200_000), 'a')).toThrow(
      'a has more than 10,000 significant digits.',
    );
    expect(performance.now() - start).toBeLessThan(100);
  });
});
