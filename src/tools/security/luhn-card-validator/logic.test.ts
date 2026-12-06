import { describe, expect, it } from 'vitest';
import {
  checkCard,
  detectNetwork,
  groupDigits,
  inspect,
  luhnCheckDigit,
  luhnValid,
  MAX_DIGITS,
  MAX_LINES,
  parseNumbers,
} from './logic';
import { s } from './strings';

describe('luhn', () => {
  it('accepts published test numbers', () => {
    for (const n of [
      '4111111111111111',
      '4012888888881881',
      '5555555555554444',
      '2223003122003222',
      '378282246310005',
      '6011111111111117',
      '3530111333300000',
      '30569309025904',
      '6200000000000005',
      '79927398713', // the worked example in most descriptions of the algorithm
    ]) {
      expect(luhnValid(n), n).toBe(true);
    }
  });

  it('rejects a mistyped digit and a swap of neighbours', () => {
    expect(luhnValid('4111111111111112')).toBe(false);
    expect(luhnValid('79927398710')).toBe(false);
    expect(luhnValid('5555555555554444')).toBe(true);
    expect(luhnValid('5555555555555444')).toBe(false);
    expect(luhnValid('')).toBe(false);
  });

  it('computes the check digit', () => {
    expect(luhnCheckDigit('7992739871')).toBe('3');
    expect(luhnCheckDigit('411111111111111')).toBe('1');
    expect(luhnCheckDigit('37828224631000')).toBe('5');
    expect(luhnCheckDigit('')).toBe('0');
  });

  it('agrees with its own check digit for every prefix of a long number', () => {
    const base = '123456789012345678';
    for (let n = 1; n <= base.length; n++) {
      const payload = base.slice(0, n);
      expect(luhnValid(payload + luhnCheckDigit(payload))).toBe(true);
    }
  });
});

describe('detectNetwork', () => {
  const name = (digits: string) => detectNetwork(digits)?.name;

  it('names the common networks', () => {
    expect(name('4111111111111111')).toBe(s.visa);
    expect(name('5555555555554444')).toBe(s.mastercard);
    expect(name('2223003122003222')).toBe(s.mastercard);
    expect(name('2720990000000006')).toBe(s.mastercard);
    expect(name('378282246310005')).toBe(s.amex);
    expect(name('6011111111111117')).toBe(s.discover);
    expect(name('6500000000000002')).toBe(s.discover);
    expect(name('3530111333300000')).toBe(s.jcb);
    expect(name('30569309025904')).toBe(s.diners);
    expect(name('6200000000000005')).toBe(s.unionpay);
    expect(name('2200000000000004')).toBe(s.mir);
  });

  it('prefers the most specific prefix', () => {
    expect(name('5019000000000000')).toBe(s.dankort); // not Mastercard's 51–55
    expect(name('6759000000000000')).toBe(s.maestro);
    expect(name('6011000000000004')).toBe(s.discover); // not RuPay's 60
    expect(name('6521000000000000')).toBe(s.rupay); // not Discover's 65
    expect(name('6500100000000000')).toBe(s.verve);
  });

  it('checks the length for the network', () => {
    expect(detectNetwork('4111111111111')?.lengthOk).toBe(true);
    expect(detectNetwork('41111111111111')?.lengthOk).toBe(false);
    expect(detectNetwork('37828224631000')?.lengthOk).toBe(false);
  });

  it('returns null for unknown prefixes and edges of ranges', () => {
    expect(detectNetwork('0000000000000000')).toBeNull();
    expect(name('2220999999999999')).toBeUndefined();
    expect(name('2721000000000000')).toBeUndefined();
    expect(name('56')).toBeUndefined();
  });
});

describe('groupDigits', () => {
  it('groups like the card is printed', () => {
    expect(groupDigits('4111111111111111')).toBe('4111 1111 1111 1111');
    expect(groupDigits('378282246310005')).toBe('3782 822463 10005');
    expect(groupDigits('30569309025904')).toBe('3056 930902 5904');
    expect(groupDigits('4222222222222')).toBe('4222 2222 2222 2');
    expect(groupDigits('123')).toBe('123');
  });
});

describe('parseNumbers', () => {
  it('ignores spaces, dashes, dots and blank lines', () => {
    expect(parseNumbers(' 4111-1111.1111 1111 \n\n\r\n5555 5555 5555 4444\r\n')).toEqual([
      '4111111111111111',
      '5555555555554444',
    ]);
  });

  it('rejects letters, Unicode digits and emoji with the line number', () => {
    expect(() => parseNumbers('4111\n4111 1111 abcd')).toThrow(s.notDigits(2));
    expect(() => parseNumbers('٤١١١١١١١١١١١١١١١')).toThrow(s.notDigits(1));
    expect(() => parseNumbers('4111 💳')).toThrow(s.notDigits(1));
    expect(() => parseNumbers('- - -')).toThrow(s.notDigits(1));
  });

  it('refuses empty, too long and too many', () => {
    expect(() => parseNumbers('')).toThrow(s.empty);
    expect(() => parseNumbers('  \n ')).toThrow(s.empty);
    expect(() => parseNumbers('1'.repeat(MAX_DIGITS + 1))).toThrow(s.tooLong(1, MAX_DIGITS));
    expect(() => parseNumbers('42\n'.repeat(MAX_LINES + 1))).toThrow(s.tooManyLines(MAX_LINES));
  });
});

describe('inspect', () => {
  it('reports a valid card', () => {
    const readout = inspect('4111 1111 1111 1111');
    expect(readout.summary).toEqual({ tone: 'ok', text: s.validSummary(s.visa) });
    const rows = readout.sections[0];
    expect(rows?.kind === 'rows' && rows.rows.map((r) => r.value)).toEqual([
      '4111 1111 1111 1111',
      s.digitCount(16),
      s.pass,
      s.checkDigitOk('1'),
      s.visa,
      s.lengthOk,
      s.mii4,
    ]);
  });

  it('reports a failing card and the digit it needs', () => {
    const readout = inspect('4111111111111112');
    expect(readout.summary).toEqual({ tone: 'danger', text: s.invalidSummary });
    const rows = readout.sections[0];
    expect(rows?.kind === 'rows' && rows.rows[3]?.value).toBe(s.checkDigitWrong('2', '1'));
  });

  it('warns about a length outside card numbers and a wrong network length', () => {
    const short = inspect('79927398713');
    expect(short.summary?.text).toBe(s.validNoNetwork);
    expect(short.sections).toContainEqual({ kind: 'note', tone: 'warn', text: s.lengthNote });
    const amex = inspect('3782822463100005');
    const rows = amex.sections[0];
    expect(rows?.kind === 'rows' && rows.rows.find((r) => r.label === s.lengthLabel)?.value).toBe(
      s.lengthWrong(s.lengthList('15')),
    );
  });

  it('describes the Visa lengths with "or"', () => {
    const check = checkCard('41111111111111');
    expect(check.network?.lengthOk).toBe(false);
    const rows = inspect('41111111111111').sections[0];
    expect(rows?.kind === 'rows' && rows.rows.find((r) => r.label === s.lengthLabel)?.value).toBe(
      s.lengthWrong(s.lengthList(`13${s.listJoin}16${s.or}19`)),
    );
  });

  it('tables several numbers', () => {
    const readout = inspect(`${s.sample}\n4111111111111112`);
    expect(readout.summary?.text).toBe(s.manySummary(4, 5));
    const table = readout.sections[0];
    expect(table?.kind).toBe('table');
    if (table?.kind !== 'table') return;
    expect(table.rows.map((r) => r[3])).toEqual([s.visa, s.mastercard, s.amex, s.discover, s.visa]);
    expect(table.rows[4]?.[2]).toBe(s.fail);
  });

  it('checks the largest allowed input quickly', () => {
    const text = Array.from({ length: MAX_LINES }, () => '4'.padEnd(MAX_DIGITS, '1')).join('\n');
    const started = performance.now();
    inspect(text);
    expect(performance.now() - started).toBeLessThan(2000);
  });
});
