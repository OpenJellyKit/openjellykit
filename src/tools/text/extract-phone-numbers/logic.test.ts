import { describe, expect, it } from 'vitest';
import { ToolError } from '@/lib/errors';
import { extractPhoneNumbers, findPhoneNumbers, toE164 } from './logic';
import { s } from './strings';

const written = (text: string) => findPhoneNumbers(text).map((phone) => phone.written);
const base = { format: 'written', countryCode: '', dropTrunkZero: true, unique: true } as const;

describe('findPhoneNumbers', () => {
  it('finds common national and international formats', () => {
    expect(
      written(
        'Call (415) 555-0142, +44 20 7946 0958, 020 7946 0321, 415.555.0199, +1-800-555-0175 or 030/1234567.',
      ),
    ).toEqual([
      '(415) 555-0142',
      '+44 20 7946 0958',
      '020 7946 0321',
      '415.555.0199',
      '+1-800-555-0175',
      '030/1234567',
    ]);
  });

  it('reads a 00 international prefix and a bracketed trunk 0', () => {
    const [a, b] = findPhoneNumbers('0044 20 7946 0321 and +44 (0)20 7946 0958');
    expect(a).toEqual({
      written: '0044 20 7946 0321',
      digits: '442079460321',
      international: true,
    });
    expect(b).toEqual({
      written: '+44 (0)20 7946 0958',
      digits: '442079460958',
      international: true,
    });
  });

  it('accepts a full-width plus and closes up runs of spaces', () => {
    expect(written('＋81  3-1234-5678')).toEqual(['+81 3-1234-5678']);
  });

  it('skips dates, IP addresses, decimals, short figures and long ids', () => {
    expect(
      written(
        'on 2024-11-30, 30/11/2024 and 2024-11-30-77, at 192.168.100.200, pi 3.14159265, order 12.50, code 555-12, ' +
          'tracking 1234567890123456789',
      ),
    ).toEqual([]);
  });

  it('skips digits that are part of a word or a longer figure', () => {
    expect(written('SKU A5551234567 and 5551234567B and 1,555,123,4567')).toEqual([]);
  });

  it('takes a bare run of ten or eleven digits but not a shorter one', () => {
    expect(written('5551234567 and 07911123456 and 1234567')).toEqual([
      '5551234567',
      '07911123456',
    ]);
  });

  it('handles text in other scripts around the numbers', () => {
    expect(written('電話：03-1234-5678まで。Тел.: +7 495 123-45-67')).toEqual([
      '03-1234-5678',
      '+7 495 123-45-67',
    ]);
  });

  it('ends a number at "ext" and skips one glued to x', () => {
    expect(written('555-123-4567 ext. 12 and 555-765-4321x9')).toEqual(['555-123-4567']);
  });

  it('is empty for empty text', () => {
    expect(findPhoneNumbers('')).toEqual([]);
  });
});

describe('toE164', () => {
  const one = (text: string) => {
    const phone = findPhoneNumbers(text)[0];
    if (!phone) throw new Error('no phone');
    return phone;
  };

  it('keeps international numbers as they are', () => {
    expect(toE164(one('+44 20 7946 0958'), '', true)).toBe('+442079460958');
  });

  it('adds the country code and drops the trunk 0', () => {
    expect(toE164(one('020 7946 0958'), '44', true)).toBe('+442079460958');
    expect(toE164(one('020 7946 0958'), '44', false)).toBe('+4402079460958');
  });

  it('does not add a second 1 to North American numbers', () => {
    expect(toE164(one('1 (415) 555-0142'), '1', true)).toBe('+14155550142');
    expect(toE164(one('(415) 555-0142'), '1', true)).toBe('+14155550142');
  });

  it('gives null without a country code or when the result is too long', () => {
    expect(toE164(one('020 7946 0958'), '', true)).toBeNull();
    expect(toE164(one('123 456 789 012 345'), '44', true)).toBeNull();
  });
});

describe('extractPhoneNumbers', () => {
  it('lists the sample as written, once each', () => {
    const result = extractPhoneNumbers(s.sample, base);
    expect(result.output).toBe(
      [
        '+44 20 7946 0958',
        '020 7946 0321',
        '0044 20 7946 0321',
        '(415) 555-0142',
        '415.555.0199',
        '+1-800-555-0175',
      ].join('\n'),
    );
    expect(result.notice).toEqual({ tone: 'ok', text: '6 phone numbers found.' });
  });

  it('writes digits only', () => {
    expect(
      extractPhoneNumbers('(415) 555-0142 or +44 20 7946 0958', { ...base, format: 'digits' })
        .output,
    ).toBe('4155550142\n+442079460958');
  });

  it('writes E.164 and merges the same number written two ways', () => {
    const result = extractPhoneNumbers('020 7946 0321 / 0044 20 7946 0321 / +44 (0)20 7946 0321', {
      ...base,
      format: 'e164',
      countryCode: '+44',
    });
    expect(result.output).toBe('+442079460321');
    expect(result.notice.text).toBe('1 phone number found.');
  });

  it('keeps repeats when asked', () => {
    const options = { ...base, unique: false } as const;
    expect(extractPhoneNumbers('555-123-4567, 555-123-4567', options).output).toBe(
      '555-123-4567\n555-123-4567',
    );
  });

  it('says which numbers still need a country code', () => {
    const result = extractPhoneNumbers('020 7946 0321 and +1 415 555 0142', {
      ...base,
      format: 'e164',
    });
    expect(result.output).toBe('020 7946 0321\n+14155550142');
    expect(result.notice.text).toBe(
      '2 phone numbers found. 1 number without a country code is shown as written: enter a country calling code to convert it.',
    );
  });

  it('says which numbers could not be converted', () => {
    const result = extractPhoneNumbers('123 456 789 012 345', {
      ...base,
      format: 'e164',
      countryCode: '44',
    });
    expect(result.notice.text).toBe(
      '1 phone number found. 1 number could not be written in E.164 and is shown as written.',
    );
  });

  it('refuses a country code that is not one', () => {
    const run = (countryCode: string) =>
      extractPhoneNumbers('020 7946 0321', { ...base, format: 'e164', countryCode });
    expect(() => run('UK')).toThrow(ToolError);
    expect(() => run('4444')).toThrow(s.badCountryCode);
    expect(() => run('044')).toThrow(s.badCountryCode);
    expect(run(' 44 ').output).toBe('+442079460321');
  });

  it('ignores a bad country code when it is not used', () => {
    expect(extractPhoneNumbers('020 7946 0321', { ...base, countryCode: 'UK' }).output).toBe(
      '020 7946 0321',
    );
  });

  it('says so when there are none', () => {
    expect(extractPhoneNumbers('no numbers here', base)).toEqual({
      output: '',
      notice: { tone: 'info', text: 'No phone numbers found.' },
    });
  });

  it('copes with a large text of digits and separators quickly', () => {
    const text = '1-'.repeat(200_000) + ' ' + '9 '.repeat(200_000);
    const started = performance.now();
    extractPhoneNumbers(text, base);
    expect(performance.now() - started).toBeLessThan(3000);
  });
});
