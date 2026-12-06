import { describe, expect, it } from 'vitest';
import { ToolError } from '@/lib/errors';
import { formatAmounts, makeFormatter, parseAmount } from './logic';
import type { Options } from './options';
import { s } from './strings';

const base: Options = {
  locale: 'en-US',
  currency: 'USD',
  display: 'symbol',
  negatives: 'standard',
  decimals: 'auto',
  grouping: true,
  plainSpaces: false,
  inputDecimal: 'dot',
};

const run = (input: string, options: Partial<Options> = {}) =>
  formatAmounts(input, { ...base, ...options });

const message = (fn: () => unknown) => {
  try {
    fn();
  } catch (error) {
    expect(error).toBeInstanceOf(ToolError);
    return (error as Error).message;
  }
  throw new Error('expected a ToolError');
};

describe('parseAmount', () => {
  it('reads plain, signed and grouped amounts', () => {
    expect(parseAmount('1234.5', 'dot')).toEqual({ decimal: '1234.5', value: 1234.5 });
    expect(parseAmount('  -89.99 ', 'dot')).toEqual({ decimal: '-89.99', value: -89.99 });
    expect(parseAmount('+12', 'dot')).toEqual({ decimal: '12', value: 12 });
    expect(parseAmount('1,000,000', 'dot')?.decimal).toBe('1000000');
    expect(parseAmount('12,34,567.25', 'dot')?.decimal).toBe('1234567.25');
    expect(parseAmount("1'234.50", 'dot')?.decimal).toBe('1234.50');
    expect(parseAmount('1 234', 'dot')?.decimal).toBe('1234');
    expect(parseAmount('.5', 'dot')?.decimal).toBe('0.5');
    expect(parseAmount('007', 'dot')?.decimal).toBe('7');
  });

  it('reads negatives in parentheses, with a Unicode minus or a trailing minus', () => {
    expect(parseAmount('(250)', 'dot')?.decimal).toBe('-250');
    expect(parseAmount('−42', 'dot')?.decimal).toBe('-42');
    expect(parseAmount('42-', 'dot')?.decimal).toBe('-42');
    expect(parseAmount('-(5)', 'dot')).toBeNull();
    expect(parseAmount('--5', 'dot')).toBeNull();
  });

  it('ignores a currency symbol or code on either side', () => {
    expect(parseAmount('$ 42.10', 'dot')?.decimal).toBe('42.10');
    expect(parseAmount('-$42', 'dot')?.decimal).toBe('-42');
    expect(parseAmount('€-3', 'dot')?.decimal).toBe('-3');
    expect(parseAmount('42 USD', 'dot')?.decimal).toBe('42');
    expect(parseAmount('US$7', 'dot')?.decimal).toBe('7');
    expect(parseAmount('₹1,00,000', 'dot')?.decimal).toBe('100000');
    expect(parseAmount('12 apples', 'dot')).toBeNull();
  });

  it('reads a comma as the decimal mark when asked', () => {
    expect(parseAmount('1.234,56', 'comma')?.decimal).toBe('1234.56');
    expect(parseAmount('1 234,5 €', 'comma')?.decimal).toBe('1234.5');
    expect(parseAmount('0,99', 'comma')?.value).toBe(0.99);
    expect(parseAmount('1,234.56', 'comma')).toBeNull();
  });

  it('refuses text that is not an amount', () => {
    for (const text of [
      '',
      '   ',
      'abc',
      '1,5',
      '1,2345',
      '12,34',
      '1.2.3',
      '1e5',
      '5.',
      '$',
      '-',
    ]) {
      expect(parseAmount(text, 'dot')).toBeNull();
    }
  });

  it('refuses more than 15 significant or whole digits', () => {
    expect(parseAmount('123456789012345', 'dot')?.value).toBe(123456789012345);
    expect(parseAmount('1234567890123456', 'dot')).toBeNull();
    expect(parseAmount('0.1234567890123456', 'dot')).toBeNull();
    expect(parseAmount('1000000000000000', 'dot')).toBeNull();
    expect(parseAmount('12345678.1234567', 'dot')?.decimal).toBe('12345678.1234567');
  });

  it('refuses a very long line quickly instead of freezing', () => {
    const lines = [
      `1${'a'.repeat(20_000)}1`,
      `1${'0'.repeat(20_000)}1`,
      `${'1,000'.repeat(50_000)}`,
    ];
    const started = performance.now();
    for (const line of lines) expect(parseAmount(line, 'dot')).toBeNull();
    expect(performance.now() - started).toBeLessThan(500);
  });

  it('drops the sign of zero', () => {
    expect(parseAmount('-0', 'dot')?.decimal).toBe('0');
    expect(parseAmount('(0.00)', 'dot')?.decimal).toBe('0.00');
  });
});

describe('formatAmounts', () => {
  it('formats US dollars', () => {
    expect(run('1234.5\n-89.99\n0.5').output).toBe('$1,234.50\n-$89.99\n$0.50');
  });

  it('uses accounting parentheses for negatives', () => {
    expect(run('-5\n5', { negatives: 'accounting' }).output).toBe('($5.00)\n$5.00');
  });

  it('follows the locale: German euros, Swiss francs, Indian rupees, yen', () => {
    expect(run('1234.5', { locale: 'de-DE', currency: 'EUR' }).output).toBe('1.234,50 €');
    expect(run('1234567.891', { locale: 'de-CH', currency: 'CHF' }).output).toBe(
      "CHF\u00a01'234'567.89",
    );
    expect(run('12345678.5', { locale: 'en-IN', currency: 'INR' }).output).toBe('₹1,23,45,678.50');
    expect(run('1234.5', { locale: 'ja-JP', currency: 'JPY' }).output).toBe('￥1,235');
  });

  it('shows the currency as a code, a narrow symbol or a name', () => {
    expect(run('2', { display: 'code' }).output).toBe('USD 2.00');
    expect(run('2', { locale: 'en-CA', display: 'symbol' }).output).toBe('US$2.00');
    expect(run('2', { locale: 'en-CA', display: 'narrowSymbol' }).output).toBe('$2.00');
    expect(run('2', { display: 'name' }).output).toBe('2.00 US dollars');
    expect(run('1', { display: 'name' }).output).toBe('1.00 US dollars');
  });

  it('sets the decimal places and grouping', () => {
    expect(run('1234.5678', { decimals: '0' }).output).toBe('$1,235');
    expect(run('1234.5678', { decimals: '3' }).output).toBe('$1,234.568');
    expect(run('1234.5', { decimals: '4', grouping: false }).output).toBe('$1234.5000');
  });

  it('rounds half away from zero on the decimal as written', () => {
    expect(run('1.005\n2.675\n-0.125').output).toBe('$1.01\n$2.68\n-$0.13');
  });

  it('never shows a negative zero', () => {
    expect(run('-0.001\n-0.004').output).toBe('$0.00\n$0.00');
    expect(run('-0.4', { decimals: '0' }).output).toBe('$0');
    expect(run('-0.5', { decimals: '0' }).output).toBe('-$1');
  });

  it('replaces non-breaking spaces with plain ones when asked', () => {
    const output = run('1234.5', { locale: 'fr-FR', currency: 'EUR', plainSpaces: true }).output;
    expect(output).toBe('1 234,50 €');
    expect(output).not.toMatch(/[  ]/);
  });

  it('keeps blank lines and leaves unreadable lines as written, saying so', () => {
    const result = run('10\n\nnot money\n20\n1,5');
    expect(result.output).toBe('$10.00\n\nnot money\n$20.00\n1,5');
    expect(result.notice).toEqual({ tone: 'warn', text: s.skipped(2, 3) });
    expect(s.skipped(1, 4)).toContain('was left');
  });

  it('reports how many amounts were formatted', () => {
    expect(run('1\r\n2\r\n3').notice).toEqual({ tone: 'info', text: s.done(3) });
    expect(run('1\r\n2').output).toBe('$1.00\n$2.00');
  });

  it('formats every line of a large list', () => {
    const input = Array.from({ length: 50_000 }, (_, i) => String(i * 1.5)).join('\n');
    const result = run(input);
    const lines = result.output.split('\n');
    expect(lines).toHaveLength(50_000);
    expect(lines[49_999]).toBe('$74,998.50');
  });

  it('keeps the largest accepted amount exact', () => {
    expect(run('999999999999999').output).toBe('$999,999,999,999,999.00');
    expect(run('1234567890.12345', { decimals: '4' }).output).toBe('$1,234,567,890.1235');
  });

  it('says when the browser lacks the locale and falls back', () => {
    const result = run('1', { locale: 'xx-YY' });
    expect(result.notice?.tone).toBe('warn');
    expect(result.notice?.text).toContain('xx-YY');
  });
});

describe('makeFormatter', () => {
  it('normalises the locale and currency as typed', () => {
    const f = makeFormatter({ ...base, locale: ' EN-gb ', currency: ' gbp ' });
    expect(f.asked).toBe('en-GB');
    expect(f.format({ decimal: '3.5', value: 3.5 })).toBe('£3.50');
    expect(f.fractionDigits).toBe(2);
  });

  it('rejects bad locales and currencies with a message for each', () => {
    expect(message(() => makeFormatter({ ...base, locale: '  ' }))).toBe(s.enterLocale);
    expect(message(() => makeFormatter({ ...base, locale: 'en_US!' }))).toBe(s.badLocale('en_US!'));
    expect(message(() => makeFormatter({ ...base, currency: '' }))).toBe(s.enterCurrency);
    expect(message(() => makeFormatter({ ...base, currency: 'US' }))).toBe(s.badCurrency('US'));
    expect(message(() => makeFormatter({ ...base, currency: '€' }))).toBe(s.badCurrency('€'));
    expect(message(() => makeFormatter({ ...base, currency: 'QQQ' }))).toBe(
      s.unknownCurrency('QQQ'),
    );
  });

  it('rejects a bad option before reading any amount', () => {
    expect(() => run('1', { currency: 'nope' })).toThrow(ToolError);
  });
});
