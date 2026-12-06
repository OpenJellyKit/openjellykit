import { describe, expect, it } from 'vitest';
import { GROWTH_TIMEOUT, measureGrowth } from '@/lib/growth';
import { arrange, findEmails, findUrls } from './index';

describe('findEmails', () => {
  it('finds addresses in running text, in order, without the punctuation around them', () => {
    const text =
      'Write to Ana.Silva+news@Example.COM, or (bob_99@mail.co.uk). Support: <help@service.io>. Bye.';
    expect(findEmails(text)).toEqual([
      'Ana.Silva+news@example.com',
      'bob_99@mail.co.uk',
      'help@service.io',
    ]);
  });

  it('reads mailto links and addresses at the very start and end', () => {
    expect(findEmails('a@b.cd mailto:x.y@z.org z@last.net')).toEqual([
      'a@b.cd',
      'x.y@z.org',
      'z@last.net',
    ]);
  });

  it('accepts international letters in both parts', () => {
    expect(findEmails('Kontakt: jürgen@müller.de и иван@почта.рф')).toEqual([
      'jürgen@müller.de',
      'иван@почта.рф',
    ]);
  });

  it('rejects things that only look like addresses', () => {
    const text = [
      '@handle',
      'name@',
      'user@localhost',
      'a..b@x.com',
      'a.@x.com',
      'x@-bad.com',
      'x@bad-.com',
      'x@site.c',
      'x@site.123',
      'price@2x.png1',
      'twitter.com/@someone',
    ].join(' ');
    expect(findEmails(text)).toEqual([]);
  });

  it('drops leading full stops from the part before the @', () => {
    expect(findEmails('...me@x.org')).toEqual(['me@x.org']);
  });

  it('refuses parts longer than the standard allows', () => {
    expect(findEmails(`${'a'.repeat(65)}@x.com`)).toEqual([]);
    expect(findEmails(`${'a'.repeat(64)}@x.com`)).toHaveLength(1);
    expect(findEmails(`a@${'b'.repeat(250)}.com`)).toEqual([]);
  });

  it('handles emoji next to an address', () => {
    expect(findEmails('📧hi@x.io🎉')).toEqual(['hi@x.io']);
  });

  it('finds nothing in empty text', () => {
    expect(findEmails('')).toEqual([]);
  });

  it(
    'takes time in proportion to the length of hostile input',
    () => {
      expect(findEmails('a'.repeat(2_000_000) + '@')).toEqual([]);
      // A run with no '@' is scanned so quickly that below 2 MB the fixed cost of a call hides
      // how the time grows; the others are slower per character.
      for (const [hostile, max] of [
        [(size: number) => 'a'.repeat(size) + '@', 2_000_000],
        [(size: number) => '@a.'.repeat(size), 500_000],
        [(size: number) => 'x@'.repeat(size), 500_000],
      ] as const) {
        const growth = measureGrowth(hostile, findEmails, { start: 2_000, max });
        expect(growth.ok, `${hostile(2)}: ${growth.detail}`).toBe(true);
      }
    },
    GROWTH_TIMEOUT,
  );
});

describe('findUrls', () => {
  it('finds http, https and www links and trims sentence punctuation', () => {
    const text =
      'See https://example.com/docs?page=2#intro, and http://test.org. Also www.site.co.uk/a!';
    expect(findUrls(text)).toEqual([
      'https://example.com/docs?page=2#intro',
      'http://test.org',
      'www.site.co.uk/a',
    ]);
  });

  it('keeps balanced brackets and drops an unmatched closing one', () => {
    expect(
      findUrls('(read https://en.wikipedia.org/wiki/Mercury_(planet)) [link](https://a.io/x)'),
    ).toEqual(['https://en.wikipedia.org/wiki/Mercury_(planet)', 'https://a.io/x']);
  });

  it('stops at quotes, angle brackets and whitespace', () => {
    expect(findUrls('<a href="https://x.com/p">x</a> <https://y.com>\thttps://z.com\nend')).toEqual(
      ['https://x.com/p', 'https://y.com', 'https://z.com'],
    );
  });

  it('accepts ports, user names, upper case and international hosts', () => {
    expect(
      findUrls(
        'HTTPS://Example.COM/A http://localhost:3000/x http://u@host.net https://例子.测试/路径',
      ),
    ).toEqual([
      'HTTPS://Example.COM/A',
      'http://localhost:3000/x',
      'http://u@host.net',
      'https://例子.测试/路径',
    ]);
  });

  it('stops at CJK punctuation', () => {
    expect(findUrls('网址：https://example.cn，谢谢。')).toEqual(['https://example.cn']);
  });

  it('rejects prefixes with nothing usable after them', () => {
    expect(findUrls('http:// https://. www. www.nodot awww.example.com https://-bad.com')).toEqual(
      [],
    );
  });

  it('does not match inside a longer word', () => {
    expect(findUrls('xhttps://a.com')).toEqual([]);
  });

  it('can be called repeatedly', () => {
    expect(findUrls('https://a.com')).toEqual(['https://a.com']);
    expect(findUrls('https://a.com')).toEqual(['https://a.com']);
    expect(findUrls('')).toEqual([]);
  });

  it(
    'takes time in proportion to a huge link and to many prefixes',
    () => {
      expect(findUrls(`https://a.com/${'x'.repeat(2_000_000)}`)).toHaveLength(1);
      expect(findUrls('www. '.repeat(400_000))).toEqual([]);
      for (const hostile of [
        (size: number) => `https://a.com/${'x'.repeat(size)}`,
        (size: number) => 'www. '.repeat(size),
      ]) {
        const growth = measureGrowth(hostile, findUrls, { start: 2_000, max: 500_000 });
        expect(growth.ok, `${hostile(2)}: ${growth.detail}`).toBe(true);
      }
    },
    GROWTH_TIMEOUT,
  );

  it(
    'takes time in proportion to a long run of closing brackets after a link',
    () => {
      expect(findUrls(`https://a.com/(x)${')'.repeat(200_000)}`)).toEqual(['https://a.com/(x)']);
      expect(findUrls(`https://a.com/${').'.repeat(100_000)}`)).toEqual(['https://a.com/']);
      for (const hostile of [
        (size: number) => `https://a.com/(x)${')'.repeat(size)}`,
        (size: number) => `https://a.com/${').'.repeat(size)}`,
      ]) {
        const growth = measureGrowth(hostile, findUrls, { start: 2_000, max: 200_000 });
        expect(growth.ok, `${hostile(2)}: ${growth.detail}`).toBe(true);
      }
    },
    GROWTH_TIMEOUT,
  );
});

describe('arrange', () => {
  const items = ['b@x.com', 'A@x.com', 'B@x.com', 'a@x.com', 'b@x.com'];

  it('keeps everything in order found', () => {
    expect(arrange(items, { unique: false, order: 'appearance' })).toEqual(items);
  });

  it('removes exact duplicates, or duplicates in any case when asked', () => {
    expect(arrange(items, { unique: true, order: 'appearance' })).toEqual([
      'b@x.com',
      'A@x.com',
      'B@x.com',
      'a@x.com',
    ]);
    expect(arrange(items, { unique: true, order: 'appearance' }, true)).toEqual([
      'b@x.com',
      'A@x.com',
    ]);
  });

  it('sorts alphabetically without regard to case, upper case first on a tie', () => {
    expect(arrange(items, { unique: false, order: 'sorted' })).toEqual([
      'A@x.com',
      'a@x.com',
      'B@x.com',
      'b@x.com',
      'b@x.com',
    ]);
  });

  it('handles an empty list', () => {
    expect(arrange([], { unique: true, order: 'sorted' })).toEqual([]);
  });
});
