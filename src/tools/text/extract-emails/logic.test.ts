import { describe, expect, it } from 'vitest';
import { ToolError } from '@/lib/errors';
import { defaultValues, isVisible } from '@/lib/fields';
import { extract, extractHashtags, extractMentions, FIND_LIMITS } from './logic';
import {
  averageDecimals,
  extractNumbers,
  findNumbers,
  formatDecimal,
  sumDecimals,
  type Decimal,
} from './numbers';
import { fields, type Find, type Options } from './options';
import { extractPhoneNumbers, findPhoneNumbers, toE164 } from './phones';
import { s } from './strings';

const defaults = defaultValues(fields);
const run = (text: string, overrides: Partial<Options> = {}) =>
  extract(text, { ...defaults, ...overrides });

describe('extract emails', () => {
  it('finds the sample’s addresses, deduplicated without regard to case and sorted', () => {
    expect(run(s.sample)).toEqual({
      output: 'Jon.Park@example.com\nmaria.lopez@example.com\npress@example.org',
      notice: { tone: 'info', text: '3 email addresses, 1 duplicate removed.' },
    });
  });

  it('keeps duplicates and the order found when asked', () => {
    const text = 'b@x.io, A@x.io; b@x.io';
    expect(run(text, { unique: false, order: 'appearance' }).output).toBe('b@x.io\nA@x.io\nb@x.io');
    expect(run(text, { order: 'appearance' }).output).toBe('b@x.io\nA@x.io');
  });

  it('treats addresses differing only in case as one', () => {
    expect(run('Ann@X.io ann@x.io ANN@x.IO')).toEqual({
      output: 'Ann@x.io',
      notice: { tone: 'info', text: '1 email address, 2 duplicates removed.' },
    });
  });

  it('handles international addresses', () => {
    expect(run('Пишите: иван@почта.рф').output).toBe('иван@почта.рф');
  });

  it('says so when there is nothing to find', () => {
    expect(run('no addresses @here')).toEqual({
      output: '',
      notice: { tone: 'warn', text: s.noEmails },
    });
    expect(run('')).toEqual({ output: '', notice: { tone: 'warn', text: s.noEmails } });
  });
});

describe('extract links', () => {
  it('finds the sample’s links, trimmed of punctuation', () => {
    expect(run(s.sample, { find: 'urls' })).toEqual({
      output: [
        'https://docs.example.com/guides/launch_(2026)',
        'https://intranet.example.com/launch/review-deck?v=3',
        'www.example.org/videos/launch',
      ].join('\n'),
      notice: { tone: 'info', text: '3 links.' },
    });
  });

  it('keeps links that differ only in case apart', () => {
    expect(run('https://x.io/A https://x.io/a https://x.io/A', { find: 'urls' })).toEqual({
      output: 'https://x.io/A\nhttps://x.io/a',
      notice: { tone: 'info', text: '2 links, 1 duplicate removed.' },
    });
  });

  it('says so when there is nothing to find', () => {
    expect(run('example.com is not linked', { find: 'urls' })).toEqual({
      output: '',
      notice: { tone: 'warn', text: s.noUrls },
    });
  });

  it('copes with two megabytes of links', () => {
    const text = 'see https://example.com/page and '.repeat(60_000);
    const started = performance.now();
    expect(run(text, { find: 'urls' }).notice.text).toBe('1 link, 59,999 duplicates removed.');
    expect(performance.now() - started).toBeLessThan(5_000);
  });
});

/*
 * Hashtags and mentions. The Extract Hashtags and Extract Mentions routes are this tool opened on
 * those finds.
 */
const tallyBase = { order: 'frequency', counts: true, mergeCase: true } as const;

describe('extractHashtags', () => {
  it('lists each tag once with its count, most used first', () => {
    const result = extractHashtags('#b #a #B #c #a #b', tallyBase);
    expect(result.output).toBe('#b\t3\n#a\t2\n#c\t1');
    expect(result.notice).toEqual({ tone: 'ok', text: '6 hashtags found, 3 different.' });
  });

  it('lists tags without counts, in order of first appearance', () => {
    expect(
      extractHashtags('#b #a #B', { ...tallyBase, order: 'appearance', counts: false }).output,
    ).toBe('#b\n#a');
  });

  it('lists tags alphabetically', () => {
    const options = { ...tallyBase, order: 'alpha', counts: false } as const;
    expect(extractHashtags('#zeta #Alpha #beta', options).output).toBe('#Alpha\n#beta\n#zeta');
  });

  it('keeps tags that differ only in case apart when asked', () => {
    expect(extractHashtags('#Tag #tag #tag', { ...tallyBase, mergeCase: false }).output).toBe(
      '#tag\t2\n#Tag\t1',
    );
  });

  it('counts one hashtag', () => {
    expect(extractHashtags('#solo', tallyBase).notice.text).toBe('1 hashtag found, 1 different.');
  });

  it('works on the sample', () => {
    const result = extractHashtags(s.hashtagsSample, tallyBase);
    expect(result.output.split('\n')[0]).toBe('#sunset\t2');
    expect(result.output).toContain('#旅行\t1');
    expect(result.notice.text).toBe('10 hashtags found, 7 different.');
  });

  it('says so when there are none', () => {
    expect(extractHashtags('no tags here, only C# and #1', tallyBase)).toEqual({
      output: '',
      notice: { tone: 'info', text: 'No hashtags found.' },
    });
  });

  it('copes with a large text', () => {
    const text = Array.from({ length: 20_000 }, (_, i) => `post ${i} #tag${i % 100}x`).join('\n');
    const result = extractHashtags(text, tallyBase);
    expect(result.output.split('\n')).toHaveLength(100);
    expect(result.notice.text).toBe('20,000 hashtags found, 100 different.');
  });
});

describe('extractMentions', () => {
  it('lists each handle once with its count, most mentioned first', () => {
    const result = extractMentions('@sam hi @Lee, @lee and @sam and @LEE', tallyBase);
    expect(result.output).toBe('@Lee\t3\n@sam\t2');
    expect(result.notice).toEqual({ tone: 'ok', text: '5 mentions found, 2 different.' });
  });

  it('lists handles in order of first appearance without counts', () => {
    const options = { ...tallyBase, order: 'appearance', counts: false } as const;
    expect(extractMentions('@zed @amy @zed', options).output).toBe('@zed\n@amy');
  });

  it('lists handles alphabetically', () => {
    const options = { ...tallyBase, order: 'alpha', counts: false } as const;
    expect(extractMentions('@zed @Amy @bo', options).output).toBe('@Amy\n@bo\n@zed');
  });

  it('keeps case apart when asked', () => {
    expect(extractMentions('@Amy @amy', { ...tallyBase, mergeCase: false }).output).toBe(
      '@Amy\t1\n@amy\t1',
    );
  });

  it('works on the sample, leaving out the e-mail address', () => {
    const result = extractMentions(s.mentionsSample, tallyBase);
    expect(result.output).toBe(
      '@maria_codes\t2\n@devon.lee\t1\n@events-team\t1\n@nadia@fosstodon.org\t1',
    );
    expect(result.output).not.toContain('example.org');
  });

  it('says so when there are none', () => {
    expect(extractMentions('write to me@example.com', tallyBase)).toEqual({
      output: '',
      notice: { tone: 'info', text: 'No @mentions found.' },
    });
  });

  it('handles Unicode handles and a single mention', () => {
    const result = extractMentions('gracias @José', tallyBase);
    expect(result.output).toBe('@José\t1');
    expect(result.notice.text).toBe('1 mention found, 1 different.');
  });

  it('copes with a large text', () => {
    const text = Array.from({ length: 30_000 }, (_, i) => `reply to @user${i % 250}`).join('\n');
    expect(extractMentions(text, tallyBase).output.split('\n')).toHaveLength(250);
  });
});

/*
 * Numbers: the Extract Numbers route.
 */
const numberBase = {
  separators: 'comma',
  negatives: true,
  order: 'appearance',
  unique: false,
} as const;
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

describe('numbers: exact arithmetic', () => {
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
    const result = extractNumbers('Spent 10.50, then 4.25 and -2', numberBase);
    expect(result.output).toBe('10.50\n4.25\n-2');
    expect(result.notice).toEqual({
      tone: 'ok',
      text: s.numbersSummary(3, '12.75', '4.25', '-2', '10.5'),
    });
  });

  it('sorts ascending and descending, keeping equal values in order', () => {
    expect(extractNumbers('3 1.0 2 1', { ...numberBase, order: 'ascending' }).output).toBe(
      '1.0\n1\n2\n3',
    );
    expect(extractNumbers('3 1 2', { ...numberBase, order: 'descending' }).output).toBe('3\n2\n1');
  });

  it('removes repeats by value, keeping the first spelling', () => {
    const result = extractNumbers('1.50, 2, 1.5, 2', { ...numberBase, unique: true });
    expect(result.output).toBe('1.50\n2');
    expect(result.notice.text).toBe(s.numbersSummary(2, '3.5', '1.75', '1.5', '2'));
  });

  it('works on the sample', () => {
    const result = extractNumbers(s.numbersSample, numberBase);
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
    expect(extractNumbers('no digits, only Q3', numberBase)).toEqual({
      output: '',
      notice: { tone: 'info', text: 'No numbers found.' },
    });
  });

  it('copes with a large text', () => {
    const text = Array.from({ length: 100_000 }, (_, i) => `row ${i}: ${i}.5`).join('\n');
    const started = performance.now();
    const result = extractNumbers(text, { ...numberBase, order: 'descending' });
    expect(result.output.split('\n')).toHaveLength(200_000);
    expect(performance.now() - started).toBeLessThan(5000);
  });
});

describe('numbers: hostile input', () => {
  it('reads a number with a very long run of trailing zeros quickly', () => {
    const started = performance.now();
    expect(dec(`1.${'0'.repeat(500_000)}`)).toEqual({ negative: false, digits: 1n, scale: 0 });
    expect(formatDecimal(dec(`2.5${'0'.repeat(1000)}`))).toBe('2.5');
    expect(formatDecimal(dec(`-0.${'0'.repeat(1000)}`))).toBe('0');
    expect(performance.now() - started).toBeLessThan(2000);
  });

  it('skips decimals whose fractional scale exceeds MAX_EXPONENT without hanging', () => {
    const tiny = `0.${'0'.repeat(500_000)}1`;
    const started = performance.now();
    const result = extractNumbers(`1 ${tiny} 2`, { ...numberBase, order: 'ascending' });
    expect(result.output).toBe('1\n2');
    expect(performance.now() - started).toBeLessThan(2000);
  });
});

/*
 * Phone numbers: the Extract Phone Numbers route.
 */
const written = (text: string) => findPhoneNumbers(text).map((phone) => phone.written);
const phoneBase = {
  format: 'written',
  countryCode: '',
  dropTrunkZero: true,
  unique: true,
} as const;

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
    const result = extractPhoneNumbers(s.phonesSample, phoneBase);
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
      extractPhoneNumbers('(415) 555-0142 or +44 20 7946 0958', { ...phoneBase, format: 'digits' })
        .output,
    ).toBe('4155550142\n+442079460958');
  });

  it('writes E.164 and merges the same number written two ways', () => {
    const result = extractPhoneNumbers('020 7946 0321 / 0044 20 7946 0321 / +44 (0)20 7946 0321', {
      ...phoneBase,
      format: 'e164',
      countryCode: '+44',
    });
    expect(result.output).toBe('+442079460321');
    expect(result.notice.text).toBe('1 phone number found.');
  });

  it('keeps repeats when asked', () => {
    const options = { ...phoneBase, unique: false } as const;
    expect(extractPhoneNumbers('555-123-4567, 555-123-4567', options).output).toBe(
      '555-123-4567\n555-123-4567',
    );
  });

  it('says which numbers still need a country code', () => {
    const result = extractPhoneNumbers('020 7946 0321 and +1 415 555 0142', {
      ...phoneBase,
      format: 'e164',
    });
    expect(result.output).toBe('020 7946 0321\n+14155550142');
    expect(result.notice.text).toBe(
      '2 phone numbers found. 1 number without a country code is shown as written: enter a country calling code to convert it.',
    );
  });

  it('says which numbers could not be converted', () => {
    const result = extractPhoneNumbers('123 456 789 012 345', {
      ...phoneBase,
      format: 'e164',
      countryCode: '44',
    });
    expect(result.notice.text).toBe(
      '1 phone number found. 1 number could not be written in E.164 and is shown as written.',
    );
  });

  it('refuses a country code that is not one', () => {
    const run = (countryCode: string) =>
      extractPhoneNumbers('020 7946 0321', { ...phoneBase, format: 'e164', countryCode });
    expect(() => run('UK')).toThrow(ToolError);
    expect(() => run('4444')).toThrow(s.badCountryCode);
    expect(() => run('044')).toThrow(s.badCountryCode);
    expect(run(' 44 ').output).toBe('+442079460321');
  });

  it('ignores a bad country code when it is not used', () => {
    expect(extractPhoneNumbers('020 7946 0321', { ...phoneBase, countryCode: 'UK' }).output).toBe(
      '020 7946 0321',
    );
  });

  it('says so when there are none', () => {
    expect(extractPhoneNumbers('no numbers here', phoneBase)).toEqual({
      output: '',
      notice: { tone: 'info', text: 'No phone numbers found.' },
    });
  });

  it('copes with a large text of digits and separators quickly', () => {
    const text = '1-'.repeat(200_000) + ' ' + '9 '.repeat(200_000);
    const started = performance.now();
    extractPhoneNumbers(text, phoneBase);
    expect(performance.now() - started).toBeLessThan(3000);
  });
});

describe('one page, six finds', () => {
  const FINDS: Find[] = ['emails', 'urls', 'hashtags', 'mentions', 'numbers', 'phones'];

  it('starts on email addresses, with the options each find has always started with', () => {
    expect(defaults).toEqual({
      find: 'emails',
      order: 'sorted',
      tallyOrder: 'frequency',
      counts: true,
      mergeCase: true,
      separators: 'comma',
      negatives: true,
      numOrder: 'appearance',
      // Numbers keep their repeats unless asked; every other list starts without them.
      numUnique: false,
      phoneFormat: 'written',
      countryCode: '',
      dropTrunkZero: true,
      unique: true,
    });
  });

  it('offers every find, and shows each one only its own options', () => {
    expect(fields.find.options.map((option) => option.value)).toEqual(FINDS);
    const shown = (find: Find, overrides: Partial<Options> = {}) =>
      Object.entries(fields)
        .filter(([, definition]) => isVisible(definition, { ...defaults, find, ...overrides }))
        .map(([name]) => name);
    expect(shown('emails')).toEqual(['find', 'order', 'unique']);
    expect(shown('urls')).toEqual(['find', 'order', 'unique']);
    expect(shown('hashtags')).toEqual(['find', 'tallyOrder', 'counts', 'mergeCase']);
    expect(shown('mentions')).toEqual(['find', 'tallyOrder', 'counts', 'mergeCase']);
    expect(shown('numbers')).toEqual(['find', 'separators', 'negatives', 'numOrder', 'numUnique']);
    expect(shown('phones')).toEqual(['find', 'phoneFormat', 'unique']);
    expect(shown('phones', { phoneFormat: 'e164' })).toEqual([
      'find',
      'phoneFormat',
      'countryCode',
      'dropTrunkZero',
      'unique',
    ]);
  });

  it('runs the find that is chosen, with that find’s options', () => {
    expect(run('#b #a #B', { find: 'hashtags' })).toEqual(extractHashtags('#b #a #B', tallyBase));
    expect(run('#b #a #B', { find: 'hashtags', tallyOrder: 'appearance', counts: false })).toEqual(
      extractHashtags('#b #a #B', { ...tallyBase, order: 'appearance', counts: false }),
    );
    expect(run('@Amy @amy', { find: 'mentions', mergeCase: false }).output).toBe(
      '@Amy\t1\n@amy\t1',
    );
    expect(run('3 1.0 2 1', { find: 'numbers', numOrder: 'ascending' }).output).toBe(
      '1.0\n1\n2\n3',
    );
    expect(run('1.234,5 und 3,5', { find: 'numbers', separators: 'period' }).output).toBe(
      '1234.5\n3.5',
    );
    expect(run('-5', { find: 'numbers', negatives: false }).output).toBe('5');
    expect(
      run('020 7946 0321', { find: 'phones', phoneFormat: 'e164', countryCode: '44' }).output,
    ).toBe('+442079460321');
    expect(
      run('020 7946 0321', {
        find: 'phones',
        phoneFormat: 'e164',
        countryCode: '44',
        dropTrunkZero: false,
      }).output,
    ).toBe('+4402079460321');
    expect(run('(415) 555-0142', { find: 'phones', phoneFormat: 'digits' }).output).toBe(
      '4155550142',
    );
  });

  it('keeps repeated numbers by default and repeated phone numbers out', () => {
    expect(run('2, 2 and 2', { find: 'numbers' }).output).toBe('2\n2\n2');
    expect(run('2, 2 and 2', { find: 'numbers', numUnique: true }).output).toBe('2');
    const twice = '555-123-4567, 555-123-4567';
    expect(run(twice, { find: 'phones' }).output).toBe('555-123-4567');
    expect(run(twice, { find: 'phones', unique: false }).output).toBe('555-123-4567\n555-123-4567');
    // Each find has its own switch: the one for numbers does not reach the phone numbers.
    expect(run(twice, { find: 'phones', numUnique: true, unique: false }).output).toBe(
      '555-123-4567\n555-123-4567',
    );
  });

  it('leaves one find’s options out of another’s result', () => {
    const text = 'b@x.io, A@x.io; b@x.io';
    expect(
      run(text, { tallyOrder: 'alpha', numOrder: 'descending', numUnique: true, counts: false }),
    ).toEqual(run(text));
    // A country code that is not one stops only the find that would use it.
    expect(run(text, { phoneFormat: 'e164', countryCode: 'UK' })).toEqual(run(text));
    expect(() => run(text, { find: 'phones', phoneFormat: 'e164', countryCode: 'UK' })).toThrow(
      s.badCountryCode,
    );
  });

  it('has an example with something to find for every find', () => {
    const samples: Record<Find, string> = {
      emails: s.sample,
      urls: s.sample,
      hashtags: s.hashtagsSample,
      mentions: s.mentionsSample,
      numbers: s.numbersSample,
      phones: s.phonesSample,
    };
    for (const find of FINDS) {
      const result = run(samples[find], { find });
      expect(result.output, find).not.toBe('');
      expect(result.notice.tone, find).not.toBe('warn');
    }
  });

  it('says so in words when nothing is found, whatever the find', () => {
    const none: Record<Find, string> = {
      emails: s.noEmails,
      urls: s.noUrls,
      hashtags: s.noHashtags,
      mentions: s.noMentions,
      numbers: s.noNumbers,
      phones: s.noPhones,
    };
    for (const find of FINDS) {
      expect(run('nothing to see here', { find }), find).toMatchObject({
        output: '',
        notice: { text: none[find] },
      });
    }
  });

  it('turns away more text than numbers or phone numbers are read from, and no other find', () => {
    expect(FIND_LIMITS).toEqual({ numbers: 1024 * 1024, phones: 2 * 1024 * 1024 });
    const overOne = 'a 1 '.repeat(300_000);
    expect(() => run(overOne, { find: 'numbers' })).toThrow(ToolError);
    expect(() => run(overOne, { find: 'numbers' })).toThrow(
      'That is 1.14 MB of text. Numbers are read from up to 1 MB at a time.',
    );
    expect(run(overOne, { find: 'phones' }).notice.text).toBe(s.noPhones);
    const overTwo = 'a 1 '.repeat(600_000);
    expect(() => run(overTwo, { find: 'phones' })).toThrow(
      'That is 2.29 MB of text. Phone numbers are read from up to 2 MB at a time.',
    );
    expect(run(overTwo, { find: 'hashtags' }).notice.text).toBe(s.noHashtags);
    expect(run(overTwo).notice.text).toBe(s.noEmails);
  });

  it('measures the limit in bytes, so text in other scripts is not let through by its length', () => {
    // 400,000 characters of three bytes each: under the limit by length, over it by size.
    const wide = '数'.repeat(400_000);
    expect(wide.length).toBeLessThan(1024 * 1024);
    expect(() => run(wide, { find: 'numbers' })).toThrow(/^That is 1\.14 MB of text\./);
    expect(run('数'.repeat(300_000), { find: 'numbers' }).notice.text).toBe(s.noNumbers);
  });
});
