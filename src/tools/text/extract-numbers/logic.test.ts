import { describe, expect, it } from 'vitest';
import {
  averageDecimals,
  extractNumbers,
  findNumbers,
  formatDecimal,
  sumDecimals,
  type Decimal,
} from './logic';
import { s } from './strings';

const base = { separators: 'comma', negatives: true, order: 'appearance', unique: false } as const;
const texts = (text: string, style: 'comma' | 'period' | 'none' = 'comma', negatives = true) =>
  findNumbers(text, style, negatives).map((n) => n.text);
const dec = (text: string): Decimal => {
  const found = findNumbers(text, 'none', true)[0];
  if (!found) throw new Error(`no number in ${text}`);
  return found.value;
};

describe('findNumbers', () => {
  it('reads integers, decimals and negatives', () => {
    expect(texts('Buy 3 apples at 0.45 each, change -1.10 and +7')).toEqual([
      '3',
      '0.45',
      '-1.10',
      '7',
    ]);
  });

  it('reads comma-grouped thousands', () => {
    expect(texts('Revenue 1,234,567.89 vs 12,34 and 1,2345')).toEqual([
      '1234567.89',
      '12',
      '34',
      '1',
      '2345',
    ]);
  });

  it('reads period-grouped thousands with a decimal comma', () => {
    expect(texts('Preis 1.234,50 € und 3,5 kg, nicht 3.14', 'period')).toEqual([
      '1234.50',
      '3.5',
      '3',
      '14',
    ]);
  });

  it('reads no grouping at all in plain style', () => {
    expect(texts('1,234.5', 'none')).toEqual(['1', '234.5']);
  });

  it('reads the Unicode minus sign', () => {
    expect(texts('from −2 to 19')).toEqual(['-2', '19']);
  });

  it('treats a hyphen inside words and ranges as a hyphen', () => {
    expect(texts('COVID-19 in 2020-2021, pages 10-12')).toEqual(['19', '2020', '2021', '10', '12']);
  });

  it('ignores digits stuck to the end of a word but keeps numbers with units', () => {
    expect(texts('Q3 mp3 v2 H2O: 12kg, 5pm, 3rd, 100%')).toEqual(['12', '5', '3', '100']);
  });

  it('lists minus signs as positive numbers when asked', () => {
    expect(texts('-5 and −6', 'comma', false)).toEqual(['5', '6']);
  });

  it('reads a leading point and splits a version number', () => {
    expect(texts('.5 of it, version 1.2.3')).toEqual(['0.5', '1.2', '3']);
  });

  it('reads exponents and leaves out absurd ones', () => {
    const found = findNumbers('1.5e3 and 2E-2 and 1e999999', 'comma', true);
    expect(found.map((n) => n.text)).toEqual(['1.5e3', '2e-2']);
    expect(found.map((n) => formatDecimal(n.value))).toEqual(['1500', '0.02']);
  });

  it('does not take a full stop at the end of a sentence', () => {
    expect(texts('It costs 5. Then 6.')).toEqual(['5', '6']);
  });

  it('finds digits in other scripts only when they are ASCII digits', () => {
    expect(texts('価格は 1,200 円、٣ ليس رقمًا هنا')).toEqual(['1200']);
  });

  it('is empty for empty text', () => {
    expect(texts('')).toEqual([]);
  });
});

describe('exact arithmetic', () => {
  it('adds decimals without floating-point error', () => {
    expect(formatDecimal(sumDecimals([dec('0.1'), dec('0.2')]))).toBe('0.3');
    expect(formatDecimal(sumDecimals([dec('-1.10'), dec('1.1')]))).toBe('0');
  });

  it('adds numbers far beyond double precision', () => {
    expect(formatDecimal(sumDecimals([dec('9007199254740993'), dec('1')]))).toBe(
      '9007199254740994',
    );
  });

  it('rounds the average half away from zero to ten places', () => {
    expect(formatDecimal(averageDecimals([dec('1'), dec('2'), dec('2')]))).toBe('1.6666666667');
    expect(formatDecimal(averageDecimals([dec('-1'), dec('-2'), dec('-2')]))).toBe('-1.6666666667');
    expect(formatDecimal(averageDecimals([dec('1'), dec('2')]))).toBe('1.5');
  });

  it('writes small values with a leading zero', () => {
    expect(formatDecimal(dec('0.007'))).toBe('0.007');
    expect(formatDecimal(dec('-0.0'))).toBe('0');
  });
});

describe('extractNumbers', () => {
  it('lists the numbers with a summary', () => {
    const result = extractNumbers('Spent 10.50, then 4.25 and -2', base);
    expect(result.output).toBe('10.50\n4.25\n-2');
    expect(result.notice).toEqual({
      tone: 'ok',
      text: s.summary(3, '12.75', '4.25', '-2', '10.5'),
    });
  });

  it('sorts ascending and descending, keeping equal values in order', () => {
    expect(extractNumbers('3 1.0 2 1', { ...base, order: 'ascending' }).output).toBe(
      '1.0\n1\n2\n3',
    );
    expect(extractNumbers('3 1 2', { ...base, order: 'descending' }).output).toBe('3\n2\n1');
  });

  it('removes repeats by value, keeping the first spelling', () => {
    const result = extractNumbers('1.50, 2, 1.5, 2', { ...base, unique: true });
    expect(result.output).toBe('1.50\n2');
    expect(result.notice.text).toBe(s.summary(2, '3.5', '1.75', '1.5', '2'));
  });

  it('works on the sample', () => {
    const result = extractNumbers(s.sample, base);
    expect(result.output.split('\n')).toEqual([
      '2450',
      '12.5',
      '-38',
      '-1204.75',
      '46.20',
      '1980.00',
      '3.5',
      '-2',
      '19',
    ]);
  });

  it('says so when there are none', () => {
    expect(extractNumbers('no digits, only Q3', base)).toEqual({
      output: '',
      notice: { tone: 'info', text: 'No numbers found.' },
    });
  });

  it('copes with a large text', () => {
    const text = Array.from({ length: 100_000 }, (_, i) => `row ${i}: ${i}.5`).join('\n');
    const started = performance.now();
    const result = extractNumbers(text, { ...base, order: 'descending' });
    expect(result.output.split('\n')).toHaveLength(200_000);
    expect(performance.now() - started).toBeLessThan(5000);
  });
});

describe('hostile input', () => {
  it('reads a number with a very long run of trailing zeros quickly', () => {
    const started = performance.now();
    expect(dec(`1.${'0'.repeat(500_000)}`)).toEqual({ negative: false, digits: 1n, scale: 0 });
    expect(formatDecimal(dec(`2.5${'0'.repeat(1000)}`))).toBe('2.5');
    expect(formatDecimal(dec(`-0.${'0'.repeat(1000)}`))).toBe('0');
    expect(performance.now() - started).toBeLessThan(2000);
  });
});
