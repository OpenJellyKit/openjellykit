import { describe, expect, it } from 'vitest';
import {
  localeDecimalSeparator,
  localeGroupSeparator,
  numberText,
  parseNumberText,
  type NumberText,
} from './number-text';

const number = (value: number): NumberText => ({ kind: 'number', value });
const partial: NumberText = { kind: 'partial' };
const invalid: NumberText = { kind: 'invalid' };

describe('localeGroupSeparator', () => {
  it('reads the separator each locale groups thousands with', () => {
    expect(localeGroupSeparator('en-US')).toBe(',');
    expect(localeGroupSeparator('en-IN')).toBe(',');
    expect(localeGroupSeparator('de-DE')).toBe('.');
    expect(localeGroupSeparator('fr-FR')).toMatch(/^[  ]$/);
  });

  it('falls back to a comma for a tag Intl refuses', () => {
    expect(localeGroupSeparator('not a locale!')).toBe(',');
  });
});

/*
 * One row per input; one column per locale. The same text can mean different
 * numbers to different visitors only where a single comma or dot sits before
 * exactly three digits.
 */
const TABLE: readonly [string, NumberText, NumberText, NumberText, NumberText][] = [
  //  input            en-US                 de-DE              fr-FR              en-IN
  ['250000', number(250000), number(250000), number(250000), number(250000)],
  ['250,000', number(250000), number(250), number(250), number(250000)],
  ['350,000', number(350000), number(350), number(350), number(350000)],
  ['1,234,567', number(1234567), number(1234567), number(1234567), number(1234567)],
  ['1,234,567.89', number(1234567.89), number(1234567.89), number(1234567.89), number(1234567.89)],
  ['1.234.567,89', number(1234567.89), number(1234567.89), number(1234567.89), number(1234567.89)],
  ['12,34,567.89', number(1234567.89), number(1234567.89), number(1234567.89), number(1234567.89)],
  ['1.234', number(1.234), number(1234), number(1.234), number(1.234)],
  ['1.234,56', number(1234.56), number(1234.56), number(1234.56), number(1234.56)],
  ['1,5', number(1.5), number(1.5), number(1.5), number(1.5)],
  ['1.5', number(1.5), number(1.5), number(1.5), number(1.5)],
  ['0,125', number(0.125), number(0.125), number(0.125), number(0.125)],
  ['1234,567', number(1234.567), number(1234.567), number(1234.567), number(1234.567)],
  ['1,2345', number(1.2345), number(1.2345), number(1.2345), number(1.2345)],
  ['1 000', number(1000), number(1000), number(1000), number(1000)],
  ['1 000,5', number(1000.5), number(1000.5), number(1000.5), number(1000.5)],
  ['1 234 567,8', number(1234567.8), number(1234567.8), number(1234567.8), number(1234567.8)],
  ['1 000', number(1000), number(1000), number(1000), number(1000)],
  ["1'234'567.5", number(1234567.5), number(1234567.5), number(1234567.5), number(1234567.5)],
  ['1’000', number(1000), number(1000), number(1000), number(1000)],
  ['−12', number(-12), number(-12), number(-12), number(-12)],
  ['-1,250.75', number(-1250.75), number(-1250.75), number(-1250.75), number(-1250.75)],
  ['−1.234,5', number(-1234.5), number(-1234.5), number(-1234.5), number(-1234.5)],
  ['  42  ', number(42), number(42), number(42), number(42)],
];

const LOCALES = ['en-US', 'de-DE', 'fr-FR', 'en-IN'] as const;

describe('parseNumberText', () => {
  for (const [index, locale] of LOCALES.entries()) {
    it(`reads numbers as a visitor in ${locale} means them`, () => {
      const group = localeGroupSeparator(locale);
      for (const row of TABLE) {
        expect([row[0], parseNumberText(row[0], group)]).toEqual([row[0], row[index + 1]]);
      }
    });
  }

  it('never drops the digits after a separator', () => {
    for (const locale of LOCALES) {
      const result = parseNumberText('250,000', localeGroupSeparator(locale));
      expect(result.kind === 'number' && result.value >= 250).toBe(true);
      expect(parseNumberText('1,234,567', localeGroupSeparator(locale))).toEqual(number(1234567));
    }
  });

  it('accepts what a half-typed number looks like', () => {
    for (const text of ['', '   ', '-', '+', '.', ',', '-.', '−', '1e', '1e-', '2.5E+']) {
      expect([text, parseNumberText(text, ',')]).toEqual([text, partial]);
    }
    expect(parseNumberText('1.', ',')).toEqual(number(1));
    expect(parseNumberText('1,', ',')).toEqual(number(1));
    expect(parseNumberText('1,234,', ',')).toEqual(number(1234));
    expect(parseNumberText('1,234.', ',')).toEqual(number(1234));
    expect(parseNumberText('.5', ',')).toEqual(number(0.5));
    expect(parseNumberText('-.5', ',')).toEqual(number(-0.5));
  });

  it('reads exponents and plain signs', () => {
    expect(parseNumberText('1e5', ',')).toEqual(number(100000));
    expect(parseNumberText('2.5E-3', ',')).toEqual(number(0.0025));
    expect(parseNumberText('+7', ',')).toEqual(number(7));
  });

  it('turns a negative zero into zero', () => {
    const result = parseNumberText('-0', ',');
    expect(result).toEqual(number(0));
    expect(result.kind === 'number' && Object.is(result.value, -0)).toBe(false);
  });

  it('refuses what cannot become a number', () => {
    for (const text of [
      'abc',
      '12abc',
      '$100',
      '--1',
      '1-2',
      'e5',
      '-e',
      '1e5e5',
      '0x10',
      'Infinity',
      'NaN',
      '1e999',
      '1,2,3.4,5',
      '1.2.3,4.5',
      '1,234.5,6',
      '1 2 3 a',
      '١٢',
      '🙂',
    ]) {
      expect([text, parseNumberText(text, ',')]).toEqual([text, invalid]);
    }
  });

  it('uses the visitor’s own separator when none is given', () => {
    const group = localeGroupSeparator();
    expect(parseNumberText('1,234,567')).toEqual(number(1234567));
    expect(parseNumberText('250,000')).toEqual(number(group === ',' ? 250000 : 250));
  });

  it('copes with huge and hostile input in linear time', () => {
    const digits = '9'.repeat(400);
    expect(parseNumberText(digits, ',')).toEqual(invalid);
    const long = `1${',000'.repeat(50)}`;
    const result = parseNumberText(long, ',');
    expect(result.kind).toBe('number');
    const started = performance.now();
    parseNumberText(`${'1 '.repeat(50_000)}x`, ',');
    parseNumberText(`${'1,'.repeat(50_000)}.`, ',');
    expect(performance.now() - started).toBeLessThan(500);
  });
});

describe('numberText', () => {
  it('writes the decimal sign the way the visitor’s locale does, never grouping', () => {
    expect(localeDecimalSeparator('en-US')).toBe('.');
    expect(localeDecimalSeparator('de-DE')).toBe(',');
    expect(localeDecimalSeparator('fr-FR')).toBe(',');
    expect(localeDecimalSeparator('en-IN')).toBe('.');
    // A locale with a decimal sign the fields do not read falls back to the dot.
    expect(localeDecimalSeparator('ar-EG')).toBe('.');
    expect(numberText(1234.5, ',')).toBe('1234,5');
    expect(numberText(1234.5, '.')).toBe('1234.5');
    expect(numberText(-1.5e-7, ',')).toBe('-1,5e-7');
  });

  it('shows a value that reads back as the same value when edited, in every locale', () => {
    // A field shows "1.12"; someone in Germany types a 5 after it. "1.125"
    // would read as 1125 there, so the field must show "1,12" instead.
    for (const locale of ['en-US', 'de-DE', 'fr-FR', 'en-IN', 'de-CH']) {
      const group = localeGroupSeparator(locale);
      const decimal = localeDecimalSeparator(locale);
      for (const value of [1.125, 1.12, 250.5, -3.25, 0.001, 1234.567, 42]) {
        expect([locale, parseNumberText(numberText(value, decimal), group)]).toEqual([
          locale,
          number(value),
        ]);
      }
      expect([locale, parseNumberText(`${numberText(1.12, decimal)}5`, group)]).toEqual([
        locale,
        number(1.125),
      ]);
    }
  });
});
