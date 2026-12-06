import { describe, expect, it } from 'vitest';
import { defaultValues } from '@/lib/fields';
import { ToolError } from '@/lib/errors';
import { escapeXml, isW3cDate, localDate, parseLines, transform } from './logic';
import { fields, type Options } from './options';
import { s } from './strings';

const options = (over: Partial<Options> = {}): Options => ({ ...defaultValues(fields), ...over });
const NOW = new Date(2026, 11, 5, 23, 30);

describe('transform', () => {
  it('writes the exact document for one address', () => {
    expect(transform('https://example.com', options(), NOW).output).toBe(
      [
        '<?xml version="1.0" encoding="UTF-8"?>',
        '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
        '  <url>',
        '    <loc>https://example.com/</loc>',
        '  </url>',
        '</urlset>',
        '',
      ].join('\n'),
    );
  });

  it('applies defaults, and a line’s own values win', () => {
    const out = transform(
      'https://a.com/x\nhttps://a.com/y 2025-01-02 never .5',
      options({ lastmod: 'today', changefreq: 'weekly', priority: '0.8' }),
      NOW,
    ).output;
    expect(out).toContain(
      '<loc>https://a.com/x</loc>\n    <lastmod>2026-12-05</lastmod>\n    <changefreq>weekly</changefreq>\n    <priority>0.8</priority>',
    );
    expect(out).toContain(
      '<loc>https://a.com/y</loc>\n    <lastmod>2025-01-02</lastmod>\n    <changefreq>never</changefreq>\n    <priority>0.5</priority>',
    );
  });

  it('uses a fixed date and refuses a bad one', () => {
    expect(
      transform('https://a.com/', options({ lastmod: 'date', lastmodValue: '2024-02-29' }), NOW)
        .output,
    ).toContain('<lastmod>2024-02-29</lastmod>');
    expect(() =>
      transform('https://a.com/', options({ lastmod: 'date', lastmodValue: '2023-02-29' }), NOW),
    ).toThrow(new ToolError(s.badDate('2023-02-29')));
    expect(() =>
      transform('https://a.com/', options({ lastmod: 'date', lastmodValue: '' }), NOW),
    ).toThrow(ToolError);
  });

  it('encodes Unicode and escapes XML characters', () => {
    const out = transform("https://example.com/café/it's?a=1&b='x'<", options(), NOW).output;
    expect(out).toContain(
      '<loc>https://example.com/caf%C3%A9/it&apos;s?a=1&amp;b=%27x%27%3C</loc>',
    );
    expect(transform('https://bücher.example/', options(), NOW).output).toContain(
      '<loc>https://xn--bcher-kva.example/</loc>',
    );
    expect(escapeXml(`&<>"'`)).toBe('&amp;&lt;&gt;&quot;&apos;');
  });

  it('skips comments and blank lines, drops repeats and reports them', () => {
    const result = transform(
      '# pages\n\nhttps://a.com/\r\nhttps://a.com/\n  https://a.com/b  \n',
      options(),
      NOW,
    );
    expect(result.output.match(/<url>/g)).toHaveLength(2);
    expect(result.notice).toEqual({
      tone: 'ok',
      text: s.combined([s.summary(2), s.duplicates(1)]),
    });
  });

  it('warns when the addresses span several sites', () => {
    const result = transform('https://a.com/\nhttps://b.com/', options(), NOW);
    expect(result.notice.tone).toBe('warn');
    expect(result.notice.text).toContain(s.hosts(2));
  });

  it('names the line of every kind of mistake', () => {
    expect(() => transform('https://a.com/\n/relative', options(), NOW)).toThrow(
      s.badUrl(2, '/relative'),
    );
    expect(() => transform('ftp://a.com/', options(), NOW)).toThrow(s.badUrl(1, 'ftp://a.com/'));
    expect(() => transform('https://a.com/ fortnightly', options(), NOW)).toThrow(
      s.badToken(1, 'fortnightly'),
    );
    expect(() => transform('https://a.com/ 1.5', options(), NOW)).toThrow(s.badToken(1, '1.5'));
    expect(() => transform('https://a.com/ daily weekly', options(), NOW)).toThrow(
      s.repeatedToken(1, 'weekly'),
    );
    expect(() => transform(`https://a.com/${'x'.repeat(2040)}`, options(), NOW)).toThrow(
      s.tooLongUrl(1),
    );
    expect(() => transform('# only a comment\n\n', options(), NOW)).toThrow(s.noAddresses);
  });

  it('handles 50,000 addresses and refuses one more', () => {
    const lines = Array.from({ length: 50_000 }, (_, i) => `https://a.com/p${i}`);
    const result = transform(lines.join('\n'), options(), NOW);
    expect(result.notice.text).toBe(s.combined([s.summary(50_000)]));
    lines.push('https://a.com/one-more');
    expect(() => transform(lines.join('\n'), options(), NOW)).toThrow(s.tooMany(50_001));
  });
});

describe('isW3cDate', () => {
  it('accepts every W3C form and rejects impossible values', () => {
    for (const ok of [
      '2026',
      '2026-12',
      '2026-12-05',
      '2026-12-05T09:30Z',
      '2026-12-05T09:30:15+01:00',
      '2026-12-05T09:30:15.25-05:00',
    ]) {
      expect(isW3cDate(ok), ok).toBe(true);
    }
    for (const bad of [
      '2026-13',
      '2026-04-31',
      '2026-12-05T24:00Z',
      '2026-12-05T09:30',
      '05/12/2026',
      '2026-12-5',
      '',
    ]) {
      expect(isW3cDate(bad), bad).toBe(false);
    }
  });

  it('formats the local date with padding', () => {
    expect(localDate(new Date(2026, 0, 3))).toBe('2026-01-03');
  });
});

describe('parseLines', () => {
  it('does not treat __proto__ in an address as anything special', () => {
    expect(parseLines('https://a.com/__proto__').entries).toEqual([
      { loc: 'https://a.com/__proto__' },
    ]);
  });

  it('reads comma-separated lines from a CSV file instead of folding them into the address', () => {
    expect(
      parseLines('https://a.com/x,2026-01-01,weekly,0.5\nhttps://b.com,,daily').entries,
    ).toEqual([
      { loc: 'https://a.com/x', lastmod: '2026-01-01', changefreq: 'weekly', priority: '0.5' },
      { loc: 'https://b.com/', changefreq: 'daily' },
    ]);
    // A comma that is part of the path stays there.
    expect(
      parseLines('https://a.com/paris,_texas\nhttps://a.com/archive,2024\nhttps://a.com/p,1')
        .entries,
    ).toEqual([
      { loc: 'https://a.com/paris,_texas' },
      { loc: 'https://a.com/archive,2024' },
      { loc: 'https://a.com/p,1' },
    ]);
    // A comma can never be part of a host name.
    expect(() => parseLines('https://a.com,b.com/')).toThrow(s.badUrl(1, 'https://a.com,b.com/'));
  });
});
