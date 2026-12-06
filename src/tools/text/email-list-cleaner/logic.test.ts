import { describe, expect, it } from 'vitest';
import { cleanList, parseAddress, splitEntries, transform } from './logic';
import type { Options } from './options';
import { s } from './strings';

const defaults: Options = { letterCase: 'all', order: 'domain', separator: 'line', show: 'clean' };
const run = (input: string, options: Partial<Options> = {}) =>
  transform(input, { ...defaults, ...options });

describe('parseAddress', () => {
  it.each([
    'a@b.co',
    'first.last@example.com',
    'user+tag@sub.example.co.uk',
    "o'neil@example.ie",
    'x_y-z%1@ex-ample.org',
    "!#$%&'*+/=?^_`{|}~-@example.com",
    'иван@почта.рф',
    '用户@例子.广告',
    'josé@exämple.de',
    'user@xn--80ak6aa92e.com',
    'user@example.xn--p1ai',
    'user@123.example.com',
  ])('accepts %s', (address) => {
    expect(parseAddress(address)).not.toBeNull();
  });

  it.each([
    '',
    '@example.com',
    'user@',
    'user',
    'user@example',
    'user@localhost',
    'a@@example.com',
    'a@b@example.com',
    '.user@example.com',
    'user.@example.com',
    'us..er@example.com',
    'user@-example.com',
    'user@example-.com',
    'user@example..com',
    'user@.example.com',
    'user@example.c',
    'user@example.123',
    'user@[192.168.0.1]',
    'user@192.168.0.1',
    '"john smith"@example.com',
    'user name@example.com',
    'user@exa_mple.com',
    'user@example.com😀',
  ])('rejects %s', (address) => {
    expect(parseAddress(address)).toBeNull();
  });

  it('enforces the byte lengths of RFC 5321 at their boundaries', () => {
    const local64 = 'a'.repeat(64);
    expect(parseAddress(`${local64}@example.com`)).not.toBeNull();
    expect(parseAddress(`a${local64}@example.com`)).toBeNull();
    // é is two bytes in UTF-8: 32 of them are 64 bytes, 33 are too many.
    expect(parseAddress(`${'é'.repeat(32)}@example.com`)).not.toBeNull();
    expect(parseAddress(`${'é'.repeat(33)}@example.com`)).toBeNull();
    const label63 = 'b'.repeat(63);
    expect(parseAddress(`a@${label63}.com`)).not.toBeNull();
    expect(parseAddress(`a@b${label63}.com`)).toBeNull();
    // 1 + 1 + 252 = 254 bytes is the longest address allowed.
    const domain252 = `${'c'.repeat(63)}.${'d'.repeat(63)}.${'e'.repeat(63)}.${'f'.repeat(56)}.com`;
    expect(domain252.length).toBe(252);
    expect(parseAddress(`a@${domain252}`)).not.toBeNull();
    expect(parseAddress(`ab@${domain252}`)).toBeNull();
  });

  it('returns the parts as written', () => {
    expect(parseAddress('Ann@Example.COM')).toEqual({ local: 'Ann', domain: 'Example.COM' });
  });
});

describe('splitEntries', () => {
  it('splits at line breaks, commas, semicolons and spaces', () => {
    expect(splitEntries('a@x.com\r\nb@x.com, c@x.com;d@x.com e@x.com\tf@x.com')).toEqual([
      'a@x.com',
      'b@x.com',
      'c@x.com',
      'd@x.com',
      'e@x.com',
      'f@x.com',
    ]);
  });

  it('unwraps names, mailto:, quotes, brackets and a final full stop', () => {
    expect(
      splitEntries(
        '"Ann Lee" <ann@x.com>\nBob <bob@x.com >\nmailto:c@x.com\n(d@x.com)\n\'e@x.com\'\nf@x.com.',
      ),
    ).toEqual(['ann@x.com', 'bob@x.com', 'c@x.com', 'd@x.com', 'e@x.com', 'f@x.com']);
  });

  it('unwraps an address in angle brackets that is not at the end of its entry', () => {
    expect(splitEntries('Bob <bob@x.com>.\n<ann@x.com> (work)')).toEqual([
      'Bob',
      'bob@x.com',
      'ann@x.com',
      'work',
    ]);
  });

  it('removes invisible characters and normalises accents', () => {
    const decomposed = 'josé@x.com';
    expect(splitEntries(`﻿​a@x.com‍\n${decomposed}`)).toEqual(['a@x.com', 'josé@x.com']);
  });

  it('gives nothing for empty and blank input', () => {
    expect(splitEntries('')).toEqual([]);
    expect(splitEntries(' \n\t ,;  \n')).toEqual([]);
  });
});

describe('cleanList', () => {
  it('removes duplicates without regard to case, keeping the first', () => {
    const result = cleanList('Ann@X.com\nann@x.com\nANN@x.COM\nbob@x.com', 'keep', 'original');
    expect(result.kept).toEqual(['Ann@X.com', 'bob@x.com']);
    expect(result.duplicates).toBe(2);
  });

  it('applies each letter case', () => {
    expect(cleanList('Ann.Lee@Example.COM', 'all', 'original').kept).toEqual([
      'ann.lee@example.com',
    ]);
    expect(cleanList('Ann.Lee@Example.COM', 'domain', 'original').kept).toEqual([
      'Ann.Lee@example.com',
    ]);
    expect(cleanList('Ann.Lee@Example.COM', 'keep', 'original').kept).toEqual([
      'Ann.Lee@Example.COM',
    ]);
    expect(cleanList('ИВАН@ПОЧТА.РФ', 'all', 'original').kept).toEqual(['иван@почта.рф']);
  });

  it('sorts by domain, then by name', () => {
    const input = 'zed@b.org\namy@c.net\nbob@a.com\nann@b.org\nYan@A.com';
    expect(cleanList(input, 'all', 'domain').kept).toEqual([
      'bob@a.com',
      'yan@a.com',
      'ann@b.org',
      'zed@b.org',
      'amy@c.net',
    ]);
    expect(cleanList(input, 'keep', 'domain').kept).toEqual([
      'bob@a.com',
      'Yan@A.com',
      'ann@b.org',
      'zed@b.org',
      'amy@c.net',
    ]);
  });

  it('sorts by address, or keeps the original order', () => {
    const input = 'zed@b.org\namy@c.net\nbob@a.com';
    expect(cleanList(input, 'all', 'address').kept).toEqual([
      'amy@c.net',
      'bob@a.com',
      'zed@b.org',
    ]);
    expect(cleanList(input, 'all', 'original').kept).toEqual([
      'zed@b.org',
      'amy@c.net',
      'bob@a.com',
    ]);
  });

  it('sorts numbers in names naturally', () => {
    expect(cleanList('user10@x.com\nuser2@x.com\nuser1@x.com', 'all', 'domain').kept).toEqual([
      'user1@x.com',
      'user2@x.com',
      'user10@x.com',
    ]);
  });

  it('lists each rejected entry once but counts every one', () => {
    const result = cleanList('nope\nnope\nbad@\nok@x.com', 'all', 'domain');
    expect(result.rejected).toEqual(['nope', 'bad@']);
    expect(result.rejectedCount).toBe(3);
    expect(result.kept).toEqual(['ok@x.com']);
  });

  it('keeps keys such as __proto__ as ordinary entries', () => {
    const result = cleanList('__proto__@x.com\n__proto__\nconstructor', 'all', 'domain');
    expect(result.kept).toEqual(['__proto__@x.com']);
    expect(result.rejected).toEqual(['__proto__', 'constructor']);
  });
});

describe('transform', () => {
  it('cleans the sample to a known answer', () => {
    const result = run(s.sample);
    expect(result.output).toBe(
      [
        'billing@example.com',
        'maria.lopez@example.com',
        'jon.park@example.org',
        'press@example.org',
        'sales@example.org',
        'zoe@example.org',
        'ana.silva@mail.example.net',
        'li.wei@mail.example.net',
      ].join('\n'),
    );
    expect(result.notice).toEqual({ tone: 'info', text: s.summary(8, 1, 2) });
    expect(result.notice.text).toBe('8 addresses kept, 1 duplicate removed, 2 entries rejected.');
  });

  it('shows the rejected entries', () => {
    const result = run(s.sample, { show: 'rejected' });
    expect(result.output).toBe('support@example\nhello@@example.com');
    expect(result.notice).toEqual({ tone: 'warn', text: s.rejectedSummary(2) });
  });

  it('says when nothing was rejected', () => {
    expect(run('a@x.com', { show: 'rejected' })).toEqual({
      output: '',
      notice: { tone: 'ok', text: s.noneRejected },
    });
  });

  it('joins with each separator', () => {
    const input = 'b@x.com\na@x.com';
    expect(run(input, { separator: 'comma' }).output).toBe('a@x.com, b@x.com');
    expect(run(input, { separator: 'semicolon' }).output).toBe('a@x.com; b@x.com');
  });

  it('warns when no entry is an address', () => {
    expect(run('hello\nworld')).toEqual({
      output: '',
      notice: { tone: 'warn', text: s.nothingValid(2) },
    });
    expect(s.nothingValid(1)).toBe(
      'No valid addresses found, 1 entry rejected. Choose Show: Rejected entries to see them.',
    );
  });

  it('handles empty input', () => {
    expect(run('')).toEqual({ output: '', notice: { tone: 'warn', text: s.nothingValid(0) } });
  });

  it('uses singular words for one of each', () => {
    expect(run('a@x.com\nA@x.com\nbad').notice.text).toBe(
      '1 address kept, 1 duplicate removed, 1 entry rejected.',
    );
  });

  it('cleans a 5 MB list quickly', () => {
    const lines: string[] = [];
    let size = 0;
    for (let i = 0; size < 5 * 1024 * 1024; i++) {
      const line = `User.${i % 150_000}@Domain${i % 97}.Example.com`;
      lines.push(line);
      size += line.length + 1;
    }
    const started = performance.now();
    const result = cleanList(lines.join('\n'), 'all', 'domain');
    expect(performance.now() - started).toBeLessThan(10_000);
    expect(result.kept.length + result.duplicates).toBe(lines.length);
    expect(result.rejectedCount).toBe(0);
  });

  it('is not slowed by hostile input', () => {
    const hostile = [
      `${'a.'.repeat(500_000)}@${'-'.repeat(500_000)}`,
      '@'.repeat(1_000_000),
      `${'.'.repeat(1_000_000)}x`,
      `${')'.repeat(1_000_000)}x`,
      `<${'<'.repeat(1_000_000)}x`,
    ].join('\n');
    const started = performance.now();
    const result = cleanList(hostile, 'all', 'domain');
    expect(performance.now() - started).toBeLessThan(5_000);
    expect(result.kept).toEqual([]);
    expect(result.rejectedCount).toBe(5);
  });
});
