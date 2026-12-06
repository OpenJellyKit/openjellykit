import { describe, expect, it } from 'vitest';
import { defaultValues } from '@/lib/fields';
import { ToolError } from '@/lib/errors';
import { buildMetaTags, calculate, escapeHtml, normaliseHandle } from './logic';
import { fields, type Inputs } from './options';
import { s } from './strings';

const base = (over: Partial<Inputs> = {}): Inputs => ({ ...defaultValues(fields), ...over });

const minimal = (over: Partial<Inputs> = {}): Inputs =>
  base({
    title: 'Hello',
    description: '',
    url: '',
    siteName: '',
    image: '',
    imageAlt: '',
    ...over,
  });

describe('buildMetaTags', () => {
  it('writes the exact tags for the minimal case', () => {
    expect(buildMetaTags(minimal()).html).toBe(
      [
        '<title>Hello</title>',
        '<meta property="og:type" content="website">',
        '<meta property="og:title" content="Hello">',
        '<meta name="twitter:card" content="summary_large_image">',
      ].join('\n'),
    );
  });

  it('writes every tag when every option is on', () => {
    const result = buildMetaTags(
      base({
        title: 'Title',
        description: 'A description',
        url: 'https://example.com/a',
        siteName: 'Site',
        image: 'https://example.com/i.png',
        imageAlt: 'A mug',
        ogType: 'article',
        locale: 'en_GB',
        twitterCard: 'summary',
        twitterSite: 'site_1',
        twitterCreator: '@writer',
        robots: 'none',
        basics: true,
        repeatTwitter: true,
      }),
    );
    expect(result.html.split('\n')).toEqual([
      '<meta charset="utf-8">',
      '<meta name="viewport" content="width=device-width, initial-scale=1">',
      '<title>Title</title>',
      '<meta name="description" content="A description">',
      '<meta name="robots" content="noindex, nofollow">',
      '<link rel="canonical" href="https://example.com/a">',
      '<meta property="og:type" content="article">',
      '<meta property="og:title" content="Title">',
      '<meta property="og:description" content="A description">',
      '<meta property="og:url" content="https://example.com/a">',
      '<meta property="og:site_name" content="Site">',
      '<meta property="og:image" content="https://example.com/i.png">',
      '<meta property="og:image:alt" content="A mug">',
      '<meta property="og:locale" content="en_GB">',
      '<meta name="twitter:card" content="summary">',
      '<meta name="twitter:site" content="@site_1">',
      '<meta name="twitter:creator" content="@writer">',
      '<meta name="twitter:title" content="Title">',
      '<meta name="twitter:description" content="A description">',
      '<meta name="twitter:image" content="https://example.com/i.png">',
      '<meta name="twitter:image:alt" content="A mug">',
    ]);
    expect(result.tags).toBe(21);
  });

  it('maps each robots choice', () => {
    const robots = (value: Inputs['robots']) =>
      buildMetaTags(minimal({ robots: value }))
        .html.split('\n')
        .find((line) => line.includes('"robots"'));
    expect(robots('omit')).toBeUndefined();
    expect(robots('index')).toContain('content="index, follow"');
    expect(robots('noindex')).toContain('content="noindex, follow"');
    expect(robots('nofollow')).toContain('content="index, nofollow"');
  });

  it('escapes markup and quotes so a value cannot break out of its tag', () => {
    const html = buildMetaTags(
      minimal({ title: '</title><script>alert(1)</script>', description: 'Say "hi" & <b>' }),
    ).html;
    expect(html).not.toContain('<script>');
    expect(html).toContain('&lt;/title&gt;&lt;script&gt;');
    expect(html).toContain('content="Say &quot;hi&quot; &amp; &lt;b&gt;"');
    expect(escapeHtml(`a&b<c>"d'`)).toBe(`a&amp;b&lt;c&gt;&quot;d'`);
  });

  it('keeps Unicode, collapses line breaks and counts characters as people see them', () => {
    const result = buildMetaTags(
      minimal({ title: '  Café  ☕️  日本  ', description: 'Line one\n\nline   two 👩‍👩‍👧' }),
    );
    expect(result.html).toContain('<title>Café ☕️ 日本</title>');
    expect(result.html).toContain('content="Line one line two 👩‍👩‍👧"');
    expect(result.titleChars).toBe(9);
    expect(result.descriptionChars).toBe(19);
  });

  it('warns about lengths at the right boundaries', () => {
    expect(buildMetaTags(minimal({ title: 'x'.repeat(60) })).warnings).not.toContain(
      s.titleLength(60),
    );
    expect(buildMetaTags(minimal({ title: 'x'.repeat(61) })).warnings).toContain(s.titleLength(61));
    expect(buildMetaTags(minimal({ description: 'y'.repeat(161) })).warnings).toContain(
      s.descriptionLong(161),
    );
    expect(buildMetaTags(minimal({ description: 'y'.repeat(69) })).warnings).toContain(
      s.descriptionShort(69),
    );
    expect(buildMetaTags(minimal()).warnings).toEqual([s.noDescription, s.smallCardImage]);
    expect(buildMetaTags(minimal({ twitterCard: 'summary' })).warnings).toContain(s.noImage);
    expect(buildMetaTags(minimal({ image: 'https://example.com/a.png' })).warnings).toContain(
      s.noAlt,
    );
  });

  it('handles a very long description without trouble', () => {
    const long = 'word '.repeat(400);
    const result = buildMetaTags(minimal({ description: long }));
    expect(result.descriptionChars).toBe(1999);
  });

  it('refuses a missing title', () => {
    expect(() => buildMetaTags(minimal({ title: '  \n ' }))).toThrow(new ToolError(s.noTitle));
  });

  it('refuses relative, non-web and spaced addresses', () => {
    for (const url of ['/about', 'javascript:alert(1)', 'ftp://example.com/', 'https://a b.com']) {
      expect(() => buildMetaTags(minimal({ url }))).toThrow(s.badUrl(s.urlWhat));
      expect(() => buildMetaTags(minimal({ image: url }))).toThrow(s.badUrl(s.imageWhat));
    }
  });

  it('checks handles and locales', () => {
    expect(normaliseHandle('')).toBe('');
    expect(normaliseHandle(' @abc ')).toBe('@abc');
    expect(() => normaliseHandle('@has space')).toThrow(s.badHandle('@has space'));
    expect(() => normaliseHandle('a'.repeat(16))).toThrow(ToolError);
    expect(() => buildMetaTags(minimal({ locale: 'english' }))).toThrow(s.badLocale('english'));
  });
});

describe('calculate', () => {
  it('produces a readout with the code and a summary', () => {
    const readout = calculate(base());
    expect(readout.summary?.text).toBe(s.tagCount(10));
    expect(readout.sections.some((section) => section.kind === 'code')).toBe(true);
  });
});
