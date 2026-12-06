import { describe, expect, it } from 'vitest';
import { ToolError } from '@/lib/errors';
import { decodeXmlText, htmlToText, isAbsoluteUrl, parseRfc822, parseW3cDate } from './feed';
import {
  MAX_TABLE_ROWS,
  decodeFeedBytes,
  formatDate,
  inspect,
  orderItems,
  readFeed,
} from './logic';
import { s } from './strings';

const rss = (items: string, channel = '') => `<?xml version="1.0"?>
<rss version="2.0"><channel>
<title>Test feed</title><link>https://example.com/</link><description>About tests</description>
${channel}${items}</channel></rss>`;

const atom = (entries: string, head = '') => `<feed xmlns="http://www.w3.org/2005/Atom">
<id>urn:uuid:feed</id><title>Atom test</title><updated>2026-12-01T10:00:00Z</updated>
<author><name>Ada</name></author><link rel="self" href="https://example.com/feed.atom"/>
${head}${entries}</feed>`;

const messages = (text: string) => readFeed(text).problems.map((p) => p.message);

describe('parseRfc822', () => {
  it('reads the forms feeds use', () => {
    expect(parseRfc822('Tue, 03 Dec 2026 09:30:00 GMT')?.time).toBe(Date.UTC(2026, 11, 3, 9, 30));
    expect(parseRfc822('Sat, 07 Sep 2002 00:00:01 -0500')?.time).toBe(
      Date.UTC(2002, 8, 7, 5, 0, 1),
    );
    expect(parseRfc822('3 Dec 2026 09:30 +0130')?.time).toBe(Date.UTC(2026, 11, 3, 8, 0));
    expect(parseRfc822('Wed, 02 Oct 2002 08:00:00 EST')?.time).toBe(Date.UTC(2002, 9, 2, 13, 0));
    expect(parseRfc822('Wed, 02 October 2002 15:00:00 PDT')?.time).toBe(
      Date.UTC(2002, 9, 2, 22, 0),
    );
  });

  it('notes a missing zone and a two-digit year', () => {
    expect(parseRfc822('03 Dec 2026 09:30')).toEqual({
      time: Date.UTC(2026, 11, 3, 9, 30),
      noZone: true,
      twoDigitYear: false,
    });
    expect(parseRfc822('03 Dec 26 09:30 GMT')?.twoDigitYear).toBe(true);
    expect(parseRfc822('03 Dec 99 09:30 GMT')?.time).toBe(Date.UTC(1999, 11, 3, 9, 30));
  });

  it('refuses what is not an RFC 822 date', () => {
    for (const bad of [
      '2026-12-03T09:30:00Z',
      '30 Feb 2026 10:00 GMT',
      '03 Foo 2026 10:00 GMT',
      '03 Dec 2026 24:00 GMT',
      '03 Dec 2026 10:00 XYZ',
      '',
      'yesterday',
    ]) {
      expect(parseRfc822(bad)).toBeNull();
    }
  });
});

describe('parseW3cDate', () => {
  it('reads RFC 3339 times with zones and fractions', () => {
    expect(parseW3cDate('2003-12-13T18:30:02Z', true)).toBe(Date.UTC(2003, 11, 13, 18, 30, 2));
    expect(parseW3cDate('2003-12-13T18:30:02.25+01:00', true)).toBe(
      Date.UTC(2003, 11, 13, 17, 30, 2),
    );
    expect(parseW3cDate('2024-02-29T00:00:00-08:00', true)).toBe(Date.UTC(2024, 1, 29, 8));
  });

  it('is strict for Atom and loose for dc:date', () => {
    expect(parseW3cDate('2026-12-03', true)).toBeNull();
    expect(parseW3cDate('2026-12-03', false)).toBe(Date.UTC(2026, 11, 3));
    expect(parseW3cDate('2026-12-03T10:00Z', false)).toBe(Date.UTC(2026, 11, 3, 10));
    expect(parseW3cDate('2023-02-29T00:00:00Z', true)).toBeNull();
    expect(parseW3cDate('2026-13-01T00:00:00Z', true)).toBeNull();
    expect(parseW3cDate('Tue, 03 Dec 2026 09:30:00 GMT', false)).toBeNull();
  });
});

describe('text helpers', () => {
  it('decodes XML references and leaves unknown entities alone', () => {
    expect(decodeXmlText('a &amp; b &lt;c&gt; &#233;&#x1F600; &foo;')).toBe('a & b <c> é😀 &foo;');
    expect(decodeXmlText('&#xD800; &#1114112;')).toBe('&#xD800; &#1114112;');
  });

  it('turns description HTML into plain text', () => {
    expect(htmlToText('<p>Hello <b>there</b>&nbsp;&amp; welcome</p><p>Two</p>')).toBe(
      'Hello there & welcome Two',
    );
    expect(htmlToText('a<script>alert("x")</script>b<style>p{}</style>c<!-- note -->d')).toBe(
      'a b c d',
    );
    expect(htmlToText('<img src=x onerror=alert(1)>text')).toBe('text');
    expect(htmlToText('ünïcödé 日本 &#128512;')).toBe('ünïcödé 日本 😀');
  });

  it('keeps a less-than sign that does not start a tag, as browsers do', () => {
    expect(htmlToText('Price < 5 and size > 3')).toBe('Price < 5 and size > 3');
    expect(htmlToText('I <3 feeds, 2<4 and a <= b')).toBe('I <3 feeds, 2<4 and a <= b');
    expect(htmlToText('<b>bold</b> </i> <!x> <?y?>')).toBe('bold');
    const feed = readFeed(
      `<rss version="2.0"><channel><title>T</title><link>https://e.com/</link><description>D</description>` +
        `<item><title>a &lt; b and c &gt; d</title><guid>https://e.com/1</guid></item></channel></rss>`,
    );
    expect(feed.items[0]?.title).toBe('a < b and c > d');
  });

  it('is fast on hostile markup', () => {
    const start = performance.now();
    htmlToText('<!--'.repeat(5000) + '<script'.repeat(3000) + '<'.repeat(10000));
    expect(performance.now() - start).toBeLessThan(500);
  });

  it('recognises absolute web addresses', () => {
    expect(isAbsoluteUrl('https://example.com/a?b')).toBe(true);
    expect(isAbsoluteUrl('HTTP://example.com')).toBe(true);
    expect(isAbsoluteUrl('/relative')).toBe(false);
    expect(isAbsoluteUrl('ftp://example.com')).toBe(false);
    expect(isAbsoluteUrl('https://')).toBe(false);
  });
});

describe('readFeed: RSS 2.0', () => {
  it('reads a channel and its items', () => {
    const feed = readFeed(
      rss(
        `<item><title>One &amp; two</title><link>https://example.com/1</link>
         <guid>https://example.com/1</guid><pubDate>Tue, 03 Dec 2026 09:30:00 GMT</pubDate>
         <description><![CDATA[<p>First <em>post</em></p>]]></description>
         <dc:creator xmlns:dc="http://purl.org/dc/elements/1.1/">Bea</dc:creator></item>`,
        '<language>en</language><lastBuildDate>Wed, 04 Dec 2026 10:00:00 +0000</lastBuildDate>',
      ),
    );
    expect(feed.format).toBe('rss2');
    expect(feed.title).toBe('Test feed');
    expect(feed.language).toBe('en');
    expect(feed.updated).toBe(Date.UTC(2026, 11, 4, 10));
    expect(feed.problems).toEqual([]);
    expect(feed.items).toEqual([
      {
        index: 1,
        title: 'One & two',
        link: 'https://example.com/1',
        id: 'https://example.com/1',
        author: 'Bea',
        date: Date.UTC(2026, 11, 3, 9, 30),
        summary: 'First post',
        enclosure: null,
      },
    ]);
  });

  it('reports missing channel fields', () => {
    const text = '<rss version="2.0"><channel><title>x</title></channel></rss>';
    expect(messages(text)).toEqual([
      s.missingField('link'),
      s.missingField('description'),
      s.noItemsWarning,
    ]);
  });

  it('reports a missing channel and a missing or odd version', () => {
    expect(messages('<rss><foo/></rss>')).toEqual([s.missingVersion, s.noChannel]);
    expect(
      messages(
        rss('<item><title>a</title><guid>https://x.io/a</guid></item>').replace('2.0', '3.1'),
      ),
    ).toEqual([s.oddVersion('3.1')]);
  });

  it('reports item problems with their position', () => {
    const feed = readFeed(
      rss(`<item><guid>https://e.com/a</guid></item>
           <item><title>b</title><link>/b</link><pubDate>someday</pubDate><guid>plain-id</guid></item>
           <item><title>c</title><guid isPermaLink="false">plain-id</guid><pubDate>03 Dec 26 10:00</pubDate></item>
           <item><title>d</title></item>`),
    );
    expect(feed.problems).toEqual([
      { item: 1, severity: 'error', message: s.itemNeedsTitleOrDescription },
      { item: 2, severity: 'warning', message: s.notAbsoluteUrl('link', '/b') },
      { item: 2, severity: 'warning', message: s.guidNotUrl('plain-id') },
      { item: 2, severity: 'error', message: s.badRfc822('pubDate', 'someday') },
      { item: 3, severity: 'warning', message: s.noTimeZone('pubDate') },
      { item: 3, severity: 'warning', message: s.twoDigitYear('pubDate') },
      { item: 4, severity: 'warning', message: s.missingGuid },
      { item: 3, severity: 'warning', message: s.duplicateId('guid', 'plain-id', 2) },
    ]);
  });

  it('reads and checks enclosures', () => {
    const feed = readFeed(
      rss(`<item><title>e</title><guid>https://e.com/e</guid>
        <enclosure url="https://e.com/a.mp3" length="1024" type="audio/mpeg"/></item>
        <item><title>f</title><guid>https://e.com/f</guid><enclosure url="https://e.com/f.mp3" length="big"/></item>`),
    );
    expect(feed.items[0]?.enclosure).toEqual({
      url: 'https://e.com/a.mp3',
      type: 'audio/mpeg',
      length: 1024,
    });
    expect(feed.problems.map((p) => p.message)).toEqual([
      s.enclosureMissing('type'),
      s.enclosureBadLength('big'),
    ]);
  });
});

describe('readFeed: RSS 1.0 and Atom', () => {
  it('reads RSS 1.0 with dc:date', () => {
    const feed = readFeed(`<rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"
      xmlns="http://purl.org/rss/1.0/" xmlns:dc="http://purl.org/dc/elements/1.1/">
      <channel rdf:about="https://e.com/"><title>R1</title><link>https://e.com/</link>
      <description>d</description></channel>
      <item rdf:about="https://e.com/1"><title>One</title><link>https://e.com/1</link>
      <dc:date>2026-12-03</dc:date></item></rdf:RDF>`);
    expect(feed.format).toBe('rss1');
    expect(feed.items[0]?.date).toBe(Date.UTC(2026, 11, 3));
    expect(feed.problems).toEqual([]);
  });

  it('reads Atom entries', () => {
    const feed = readFeed(
      atom(`<entry><id>urn:1</id><title type="html">Fish &amp;amp; chips</title>
        <updated>2026-12-02T10:00:00Z</updated><published>2026-12-01T09:00:00+01:00</published>
        <link href="https://e.com/1"/><summary>Short</summary></entry>`),
    );
    expect(feed.format).toBe('atom');
    expect(feed.problems).toEqual([]);
    expect(feed.items[0]).toMatchObject({
      title: 'Fish & chips',
      link: 'https://e.com/1',
      author: 'Ada',
      date: Date.UTC(2026, 11, 1, 8),
      summary: 'Short',
    });
  });

  it('reports what Atom requires', () => {
    const text = `<feed><title>t</title><updated>2026-12-01</updated>
      <entry><title>e</title><id>urn:a</id><updated>2026-12-01T00:00:00Z</updated></entry></feed>`;
    expect(messages(text)).toEqual([
      s.atomNamespace,
      s.missingField('id'),
      s.badW3cDate('updated', '2026-12-01'),
      s.atomNoSelf,
      s.atomEntryNeedsLink,
      s.atomNoAuthor,
    ]);
  });

  it('accepts entry authors in place of a feed author', () => {
    const text = atom('', '').replace('<author><name>Ada</name></author>', '');
    expect(messages(text)).toContain(s.atomNoAuthor);
    const withEntry = text.replace(
      '</feed>',
      '<entry><id>a</id><title>a</title><updated>2026-12-01T00:00:00Z</updated><author><name>B</name></author><content>x</content></entry></feed>',
    );
    expect(messages(withEntry)).toEqual([]);
  });
});

describe('readFeed: errors', () => {
  it('refuses empty text, broken XML and other documents', () => {
    expect(() => readFeed('  ')).toThrow(s.empty);
    expect(() => readFeed('<rss><channel></rss>')).toThrow(ToolError);
    expect(() => readFeed('<rss><channel></rss>')).toThrow(/not well-formed XML/);
    expect(() => readFeed('<html><body/></html>')).toThrow(s.notAFeed('html'));
  });

  it('is not fooled by prototype names', () => {
    expect(() => readFeed('<__proto__/>')).toThrow(s.notAFeed('__proto__'));
    expect(decodeXmlText('&constructor; &__proto__;')).toBe('&constructor; &__proto__;');
  });
});

describe('decodeFeedBytes', () => {
  const latin1 = (text: string) => Uint8Array.from(Array.from(text, (c) => c.charCodeAt(0)));

  it('reads a file in the encoding its XML declaration names', () => {
    const bytes = latin1(
      `<?xml version="1.0" encoding="ISO-8859-1"?>\n<rss version="2.0"><channel><title>Café crème</title></channel></rss>`,
    );
    expect(decodeFeedBytes(bytes)).toContain('<title>Café crème</title>');
    const single = latin1(`<?xml version='1.0' encoding='windows-1252'?><a>\u0080</a>`);
    expect(decodeFeedBytes(single)).toContain('<a>€</a>');
  });

  it('reads UTF-8 by default, with or without a byte order mark', () => {
    const utf8 = new TextEncoder().encode('<rss>日本 😀 é</rss>');
    expect(decodeFeedBytes(utf8)).toBe('<rss>日本 😀 é</rss>');
    expect(decodeFeedBytes(Uint8Array.from([0xef, 0xbb, 0xbf, ...utf8]))).toBe(
      '<rss>日本 😀 é</rss>',
    );
    const declared = new TextEncoder().encode('<?xml version="1.0" encoding="UTF-8"?><a>é</a>');
    expect(decodeFeedBytes(declared)).toContain('<a>é</a>');
  });

  it('reads UTF-16 marked by a byte order mark', () => {
    const text = '<rss>é 😀</rss>';
    const le = [0xff, 0xfe];
    for (let i = 0; i < text.length; i++)
      le.push(text.charCodeAt(i) & 0xff, text.charCodeAt(i) >> 8);
    expect(decodeFeedBytes(Uint8Array.from(le))).toBe(text);
  });

  it('falls back to UTF-8 for an encoding the browser does not know', () => {
    const bytes = new TextEncoder().encode('<?xml version="1.0" encoding="x-made-up"?><a>é</a>');
    expect(decodeFeedBytes(bytes)).toContain('<a>é</a>');
    expect(decodeFeedBytes(new Uint8Array())).toBe('');
  });
});

describe('inspect', () => {
  it('summarises a clean feed', () => {
    const r = inspect(rss('<item><title>a</title><guid>https://e.com/a</guid></item>'), {
      order: 'feed',
    });
    expect(r.summary).toEqual({ tone: 'ok', text: s.summaryClean('RSS 2.0', '1 item') });
  });

  it('runs on the sample and finds its deliberate problems', () => {
    const r = inspect(s.sample, { order: 'feed' });
    expect(r.summary?.tone).toBe('warn');
    const table = r.sections.find((x) => x.kind === 'table' && x.title === s.itemsTitle);
    expect(table?.kind === 'table' && table.rows.length).toBe(3);
  });

  it('orders newest first, undated last', () => {
    const items = [
      { index: 1, date: null },
      { index: 2, date: 5 },
      { index: 3, date: 9 },
      { index: 4, date: 5 },
    ].map((x) => ({ ...x, title: '', link: '', id: '', author: '', summary: '', enclosure: null }));
    expect(orderItems(items, 'newest').map((i) => i.index)).toEqual([3, 2, 4, 1]);
    expect(orderItems(items, 'feed').map((i) => i.index)).toEqual([1, 2, 3, 4]);
  });

  it('caps the tables for a very large feed', () => {
    const many = Array.from(
      { length: 2000 },
      (_, i) => `<item><title>Item ${i}</title><guid>https://e.com/${i}</guid></item>`,
    ).join('');
    const start = performance.now();
    const r = inspect(rss(many), { order: 'newest' });
    expect(performance.now() - start).toBeLessThan(3000);
    const table = r.sections.find((x) => x.kind === 'table' && x.title === s.itemsTitle);
    expect(table?.kind === 'table' && table.rows.length).toBe(MAX_TABLE_ROWS);
    expect(r.sections).toContainEqual({
      kind: 'note',
      tone: 'info',
      text: s.moreItems(MAX_TABLE_ROWS, 2000),
    });
  });

  it('formats dates in UTC', () => {
    expect(formatDate(Date.UTC(2026, 11, 3, 9, 5))).toBe('2026-12-03 09:05 UTC');
    expect(formatDate(null)).toBe(s.unknownDate);
  });
});
