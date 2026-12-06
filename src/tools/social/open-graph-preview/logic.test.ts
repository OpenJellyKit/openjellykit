// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { ToolError } from '@/lib/errors';
import { cardReadout, prefersLargeImage, readCard, TABLE_LIMIT } from './logic';
import { s } from './strings';

describe('readCard', () => {
  it('reads the sample completely, with no warnings', () => {
    const card = readCard(s.sample);
    expect(card).toMatchObject({
      title: 'Glazing Day at the Studio',
      titleFrom: 'og:title',
      description:
        'Dipping, pouring and layering: notes from a day of glazing, and the three recipes we use most.',
      image: 'https://example.com/images/glazing-day-1200x630.jpg',
      imageAlt: 'Rows of mugs drying on a wooden shelf after glazing',
      imageWidth: 1200,
      imageHeight: 630,
      url: 'https://example.com/journal/glazing-day/',
      host: 'example.com',
      siteName: 'Clay & Kiln Journal',
      type: 'article',
      card: 'summary_large_image',
      warnings: [],
    });
    expect(card.tags[0]).toEqual({
      key: '<title>',
      value: 'Glazing Day at the Studio | Clay & Kiln',
    });
    expect(prefersLargeImage(card)).toBe(true);
  });

  it('falls back from Open Graph to twitter: tags and then to plain tags', () => {
    const card = readCard(
      '<title> Plain\n title </title><meta name="description" content="Plain description">' +
        '<meta name="twitter:image" content="https://www.cdn.example/a.png">' +
        '<link rel="Canonical" href="https://www.example.org/x">',
    );
    expect(card).toMatchObject({
      title: 'Plain title',
      titleFrom: '<title>',
      description: 'Plain description',
      descriptionFrom: 'description',
      image: 'https://www.cdn.example/a.png',
      imageFrom: 'twitter:image',
      url: 'https://www.example.org/x',
      urlFrom: '<link rel="canonical">',
      host: 'example.org',
    });
    expect(card.warnings).toEqual([s.missingOgTitle, s.missingOgDescription, s.noAlt, s.noCard]);
  });

  it('accepts og: tags written with name= and in capitals, and keeps the first of repeats', () => {
    const card = readCard(
      '<META NAME="OG:TITLE" CONTENT="First"><meta property="og:title" content="Second">',
    );
    expect(card.title).toBe('First');
    expect(card.tags.map((tag) => tag.key)).toEqual(['og:title', 'og:title']);
  });

  it('decodes entities and keeps Unicode', () => {
    const card = readCard(
      '<meta property="og:title" content="Caf&eacute; &amp; Bar &#x1F375; 日本 👩‍👩‍👧">',
    );
    expect(card.title).toBe('Café & Bar 🍵 日本 👩‍👩‍👧');
  });

  it('flags relative addresses, small images and long titles', () => {
    const card = readCard(
      `<meta property="og:title" content="${'Long title '.repeat(8)}">` +
        '<meta property="og:image" content="/img/card.png">' +
        '<meta property="og:image:width" content="400"><meta property="og:image:height" content="200">' +
        '<meta property="og:url" content="/post">',
    );
    expect(card.warnings).toContain(s.relative('og:image', '/img/card.png'));
    expect(card.warnings).toContain(s.relative('og:url', '/post'));
    expect(card.warnings).toContain(s.smallImage(400, 200));
    expect(card.warnings).toContain(s.longTitle(87));
    expect(card.host).toBe('');
  });

  it('uses the small layout when the page asks for it or has no image', () => {
    expect(
      prefersLargeImage(
        readCard(
          '<meta property="og:image" content="https://a.com/i.png"><meta name="twitter:card" content="summary">',
        ),
      ),
    ).toBe(false);
    expect(prefersLargeImage(readCard('<title>x</title>'))).toBe(false);
  });

  it('never runs scripts or inline handlers in pasted HTML', () => {
    const marker = globalThis as { pwned?: boolean };
    readCard(
      '<title>t</title><script>globalThis.pwned = true</script><img src=x onerror="globalThis.pwned = true">',
    );
    expect(marker.pwned).toBeUndefined();
  });

  it('refuses text with nothing to read', () => {
    expect(() => readCard('Just some words on a page')).toThrow(new ToolError(s.nothingFound));
    expect(() => readCard('<body><p>Hi</p></body>')).toThrow(ToolError);
  });

  it('treats a tag named __proto__ as an ordinary tag', () => {
    const card = readCard('<meta name="__proto__" content="x"><title>t</title>');
    expect(card.tags).toContainEqual({ key: '__proto__', value: 'x' });
  });
});

describe('cardReadout', () => {
  it('summarises and lists every tag', () => {
    const readout = cardReadout(readCard(s.sample));
    expect(readout.summary).toEqual({ tone: 'ok', text: s.found(13) });
    const table = readout.sections.find((section) => section.kind === 'table');
    expect(table?.kind === 'table' && table.rows).toHaveLength(13);
  });

  it('caps a huge table and says so', () => {
    const many = Array.from(
      { length: TABLE_LIMIT + 50 },
      (_, i) => `<meta name="k${i}" content="v">`,
    ).join('');
    const readout = cardReadout(readCard(many));
    const table = readout.sections.find((section) => section.kind === 'table');
    expect(table?.kind === 'table' && table.rows).toHaveLength(TABLE_LIMIT);
    expect(readout.sections).toContainEqual({
      kind: 'note',
      tone: 'info',
      text: s.shownOf(TABLE_LIMIT, TABLE_LIMIT + 50),
    });
  });
});
