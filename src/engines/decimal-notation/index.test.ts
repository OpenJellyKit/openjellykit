import { describe, expect, it } from 'vitest';
import { ToolError } from '@/lib/errors';
import {
  eNotation,
  engineeringParts,
  orderOf,
  parseNumber,
  roundSignificant,
  scientificParts,
  siPrefix,
  timesTen,
  toPlain,
  withoutUncertainZeros,
  type Decimal,
} from './index';
import { s } from './strings';

function errorOf(run: () => unknown): ToolError {
  try {
    run();
  } catch (error) {
    if (error instanceof ToolError) return error;
    throw error;
  }
  throw new Error('expected a ToolError');
}

const value = (text: string) => parseNumber(text).value;
const figs = (text: string) => parseNumber(text).sigFigs;
const sci = (v: Decimal) => timesTen(scientificParts(v));
const plain = (v: Decimal) => toPlain(v)?.text;

describe('parseNumber', () => {
  it('reads plain, E and power-of-ten forms to the same value', () => {
    for (const text of [
      '0.00450',
      '4.50e-3',
      '4.50E-3',
      '4.50 × 10^-3',
      '4.50x10⁻³',
      '4.50·10^−3',
      '4,50e-3',
    ]) {
      expect(value(text)).toEqual({ negative: false, coefficient: 450n, exponent: -5 });
    }
    expect(value('10^6')).toEqual({ negative: false, coefficient: 1n, exponent: 6 });
    expect(value('10⁶')).toEqual({ negative: false, coefficient: 1n, exponent: 6 });
    expect(value('-1,234.5')).toEqual({ negative: true, coefficient: 12345n, exponent: -1 });
    expect(value('+.5')).toEqual({ negative: false, coefficient: 5n, exponent: -1 });
    expect(value('1 000 000')).toEqual({ negative: false, coefficient: 1000000n, exponent: 0 });
    expect(value('−0')).toEqual({ negative: false, coefficient: 0n, exponent: 0 });
  });

  it('counts significant figures by the usual rules', () => {
    expect(figs('0.00450')).toEqual({ min: 3, max: 3 });
    expect(figs('1200')).toEqual({ min: 2, max: 4 });
    expect(figs('1200.')).toEqual({ min: 4, max: 4 });
    expect(figs('1.200e3')).toEqual({ min: 4, max: 4 });
    expect(figs('1002')).toEqual({ min: 4, max: 4 });
    expect(figs('100.0')).toEqual({ min: 4, max: 4 });
    expect(figs('7')).toEqual({ min: 1, max: 1 });
    expect(figs('0.000')).toEqual({ min: 0, max: 0 });
    expect(parseNumber('0.000').isZero).toBe(true);
    expect(figs('12345678901234567890123456789')).toEqual({ min: 29, max: 29 });
  });

  it('marks each digit with its role', () => {
    expect(parseNumber('-0.00450').marks).toEqual([
      { text: '-', role: 'sign' },
      { text: '0', role: 'leading' },
      { text: '.', role: 'point' },
      { text: '00', role: 'leading' },
      { text: '450', role: 'significant' },
    ]);
    expect(parseNumber('1200').marks).toEqual([
      { text: '12', role: 'significant' },
      { text: '00', role: 'uncertain' },
    ]);
    expect(parseNumber('3.0e8').marks).toEqual([
      { text: '3', role: 'significant' },
      { text: '.', role: 'point' },
      { text: '0', role: 'significant' },
      { text: 'e8', role: 'notation' },
    ]);
    expect(parseNumber('2×10^3').marks.at(-1)).toEqual({ text: ' × 10³', role: 'notation' });
  });

  it('refuses what is not a number', () => {
    expect(errorOf(() => parseNumber('  ')).message).toBe(s.empty);
    const bad = errorOf(() => parseNumber('12abc'));
    expect(bad.message).toBe(s.notANumber('12abc'));
    expect(bad.detail).toBe(s.forms);
    for (const text of ['.', '1.2.3', '1,2,3', 'e5', '1e', '--1', '1e5e5', '😀', '٣']) {
      expect(errorOf(() => parseNumber(text)).message).toBe(s.notANumber(text));
    }
    expect(errorOf(() => parseNumber('1e10001')).message).toBe(s.exponentTooLarge('10,000'));
    expect(errorOf(() => parseNumber('1e99999999999999999999')).message).toBe(
      s.exponentTooLarge('10,000'),
    );
    expect(errorOf(() => parseNumber('1'.repeat(201))).message).toBe(s.tooLong(200));
  });

  it('drops only the uncertain zeros', () => {
    expect(withoutUncertainZeros(parseNumber('1200'))).toEqual({
      negative: false,
      coefficient: 12n,
      exponent: 2,
    });
    expect(withoutUncertainZeros(parseNumber('1200.')).coefficient).toBe(1200n);
  });
});

describe('roundSignificant', () => {
  const round = (text: string, n: number, mode: 'half-up' | 'half-even' = 'half-up') =>
    plain(roundSignificant(value(text), n, mode));

  it('rounds to known answers', () => {
    expect(round('3.14159', 3)).toBe('3.14');
    expect(round('0.0012345', 2)).toBe('0.0012');
    expect(round('123456', 2)).toBe('120000');
    expect(round('9.99', 2)).toBe('10.');
    expect(round('999.5', 3)).toBe('1000');
    expect(round('-2.55', 2)).toBe('-2.6');
    expect(round('0.000999', 1)).toBe('0.001');
  });

  it('breaks ties up or to even', () => {
    expect(round('2.5', 1)).toBe('3');
    expect(round('2.5', 1, 'half-even')).toBe('2');
    expect(round('3.5', 1, 'half-even')).toBe('4');
    expect(round('-2.5', 1, 'half-even')).toBe('-2');
    expect(round('2.51', 1, 'half-even')).toBe('3');
    // Exact decimals: 1.005 is a tie here, unlike in binary floating point.
    expect(round('1.005', 3)).toBe('1.01');
  });

  it('pads with significant zeros', () => {
    expect(round('2', 3)).toBe('2.00');
    expect(round('1.2e3', 4)).toBe('1200.');
    expect(plain(roundSignificant(value('0'), 3, 'half-up'))).toBe('0');
  });
});

describe('notation', () => {
  it('writes scientific, E and engineering forms', () => {
    expect(sci(value('0.00450'))).toBe('4.50 × 10⁻³');
    expect(eNotation(scientificParts(value('123000')))).toBe('1.23000e5');
    expect(sci(value('7'))).toBe('7 × 10⁰');
    expect(sci(value('0'))).toBe('0');
    expect(sci(value('-6.022e23'))).toBe('-6.022 × 10²³');
    expect(timesTen(engineeringParts(value('0.00450')))).toBe('4.50 × 10⁻³');
    expect(timesTen(engineeringParts(value('45000')))).toBe('45.000 × 10³');
    expect(timesTen(engineeringParts(value('4.5e4')))).toBe('45 × 10³');
    expect(timesTen(engineeringParts(value('4.56e5')))).toBe('456 × 10³');
    expect(timesTen(engineeringParts(value('1e5')))).toBe('100 × 10³');
    expect(timesTen(engineeringParts(value('1.2e-7')))).toBe('120 × 10⁻⁹');
    expect(orderOf(value('0.00450'))).toBe(-3);
  });

  it('chooses SI prefixes', () => {
    expect(siPrefix(value('4.7e-6'))).toEqual({ mantissa: '4.7', symbol: 'µ' });
    expect(siPrefix(value('2200'))).toEqual({ mantissa: '2.200', symbol: 'k' });
    expect(siPrefix(value('5'))).toEqual({ mantissa: '5', symbol: '' });
    expect(siPrefix(value('1e33'))).toBeUndefined();
    expect(siPrefix(value('1e-30'))).toEqual({ mantissa: '1', symbol: 'q' });
  });

  it('writes plain decimals, flagging precision they cannot show', () => {
    expect(toPlain(value('1.20e4'))).toEqual({ text: '12000', exact: false });
    expect(toPlain(value('1.2e4'))).toEqual({ text: '12000', exact: true });
    expect(toPlain(value('1.200e3'))).toEqual({ text: '1200.', exact: true });
    expect(plain(value('6.02e-5'))).toBe('0.0000602');
    expect(plain(value('-1.5e1'))).toBe('-15');
    expect(plain(value('0e5'))).toBe('0');
    expect(plain(value('0.00'))).toBe('0.00');
    expect(plain(value('1e997'))?.length).toBe(998);
    expect(toPlain(value('1e9999'))).toBeUndefined();
  });

  it('round-trips through every notation', () => {
    for (const text of ['0.000123', '6.02214076e23', '-42', '1.000001', '9.99e-100']) {
      const v = value(text);
      expect(value(sci(v))).toEqual(v);
      expect(value(eNotation(scientificParts(v)))).toEqual(v);
      expect(value(timesTen(engineeringParts(v)))).toEqual(v);
    }
  });
});
