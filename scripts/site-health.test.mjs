import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  checkExport,
  checkPage,
  documentTitle,
  externalCitations,
  textBeforeH1,
} from './site-health.mjs';

const TITLE = 'A Title That Is Long Enough · Site';
const DESCRIPTION =
  'A description that says what the page does in enough words for a search snippet to be useful to someone.';

function page({
  route = '/pdf/merge-pdf/',
  title = TITLE,
  description = DESCRIPTION,
  h1 = '<h1>Merge PDF</h1>',
  head = '',
  main = '',
  footer = '<footer><p>Free tools.</p></footer>',
  breadcrumb = true,
} = {}) {
  const crumbs = breadcrumb
    ? `<script type="application/ld+json">${JSON.stringify({
        '@context': 'https://schema.org',
        '@type': 'BreadcrumbList',
        itemListElement: [],
      })}</script>`
    : '';
  return `<!DOCTYPE html><html><head><title>${title}</title>
<meta name="description" content="${description}"/>
<link rel="canonical" href="https://example.org${route}"/>${head}</head>
<body><main id="main">${h1}${main}${crumbs}</main>${footer}</body></html>`;
}

const codes = (html, route = '/pdf/merge-pdf/', options) =>
  checkPage(html, route, options).map((problem) => problem.code);

describe('checkPage', () => {
  it('passes a page that keeps every rule', () => {
    expect(codes(page())).toEqual([]);
  });

  it('measures the title and description as a search engine reads them', () => {
    expect(documentTitle('<head><title>Fish &amp; Chips &middot; Site</title></head>')).toBe(
      'Fish & Chips · Site',
    );
    expect(codes(page({ title: 'Too short · Site' }))).toContain('TITLE_LENGTH');
    expect(codes(page({ title: 'x'.repeat(66) }))).toContain('TITLE_LENGTH');
    expect(codes(page({ title: 'x'.repeat(65) }))).not.toContain('TITLE_LENGTH');
    expect(codes(page({ description: 'x'.repeat(99) }))).toContain('META_DESCRIPTION_LENGTH');
    expect(codes(page({ description: 'x'.repeat(161) }))).toContain('META_DESCRIPTION_LENGTH');
    expect(codes(page({ description: 'x'.repeat(160) }))).toEqual([]);
  });

  it('wants a visible h1', () => {
    expect(codes(page({ h1: '' }))).toContain('H1_MISSING');
    expect(codes(page({ h1: '<h1 class="sr-only">Hidden</h1>' }))).toContain('H1_MISSING');
    expect(codes(page({ h1: '<h1 aria-hidden="true">Hidden</h1>' }))).toContain('H1_MISSING');
  });

  it('wants a canonical link to the page itself', () => {
    expect(codes(page(), '/pdf/split-pdf/')).toContain('CANONICAL_MISMATCH');
    expect(codes(page().replace(/<link rel="canonical"[^>]*>/, ''))).toContain('CANONICAL_MISSING');
  });

  it('wants parseable JSON-LD and a breadcrumb away from the home page', () => {
    expect(codes(page({ breadcrumb: false }))).toContain('BREADCRUMB_JSONLD_MISSING');
    expect(
      codes(page({ main: '<script type="application/ld+json">{not json</script>' })),
    ).toContain('JSONLD_INVALID');
  });

  describe('on the home page', () => {
    const organization = `<script type="application/ld+json">${JSON.stringify({
      '@type': 'WebSite',
      publisher: { '@type': 'Organization', name: 'Site' },
    })}</script>`;
    const home = (extra = {}) =>
      page({
        route: '/',
        breadcrumb: false,
        head: '<meta property="og:image" content="/og.png"/><link rel="icon" href="/icon.svg"/>',
        main: `<table><tr><td>1</td></tr></table>${organization}`,
        ...extra,
      });

    it('passes with an Organization, a table, an image and an icon', () => {
      expect(codes(home(), '/')).toEqual([]);
    });

    it('wants an Organization, a server-rendered table and little text before the h1', () => {
      expect(codes(home({ main: '<table></table>' }), '/')).toContain(
        'ORGANIZATION_JSONLD_MISSING',
      );
      expect(codes(home({ main: organization }), '/')).toContain('GEO_SSR_TABLE');
      expect(
        codes(home({ main: `<template><table></table></template>${organization}` }), '/'),
      ).toContain('GEO_SSR_TABLE');
      const clutter = `<p>${'word '.repeat(30)}</p>`;
      expect(textBeforeH1(`<main>${clutter}<h1>Title</h1></main>`).length).toBeGreaterThan(120);
      expect(codes(home({ h1: `${clutter}<h1>Title</h1>` }), '/')).toContain(
        'GEO_H1_SNIPPET_CLUTTER',
      );
    });

    it('checks that the image and icon exist in the export', () => {
      const exists = (urlPath) => urlPath !== '/og.png';
      expect(codes(home(), '/', { exists })).toContain('OG_IMAGE_BROKEN');
      expect(codes(home({ head: '' }), '/')).toContain('OG_IMAGE_MISSING');
    });
  });

  describe('on the methodology page', () => {
    it('wants the methodology to cite primary sources outside the site', () => {
      const links = (hosts) =>
        hosts.map((host) => `<a href="https://${host}/spec">spec</a>`).join(' ');
      const methodology = (main) => page({ route: '/methodology/', main });
      expect(
        codes(methodology(links(['github.com', 'x.com', 'w3.org'])), '/methodology/'),
      ).toContain('METHODOLOGY_CITATIONS_LOW');
      expect(
        codes(
          methodology(links(['w3.org', 'rfc-editor.org', 'unicode.org', 'csrc.nist.gov'])),
          '/methodology/',
        ),
      ).toEqual([]);
      expect(
        externalCitations('<main><a href="/about/">x</a><a href="mailto:a@b.c">y</a></main>'),
      ).toEqual([]);
    });
  });
});

describe('checkExport', () => {
  let dir;
  afterEach(() => {
    if (dir) rmSync(dir, { recursive: true, force: true });
  });

  function write(route, html) {
    const folder = path.join(dir, route);
    mkdirSync(folder, { recursive: true });
    writeFileSync(path.join(folder, 'index.html'), html);
  }

  it('reads every page, skips the not-found page and lists missing trust pages', () => {
    dir = mkdtempSync(path.join(tmpdir(), 'site-health-'));
    write('pdf/merge-pdf', page());
    write('404', '<html></html>');
    write('_next/static', '<html></html>');
    for (const trust of ['about', 'privacy', 'terms']) {
      write(trust, page({ route: `/${trust}/` }));
    }
    const { pages, problems } = checkExport(dir);
    expect(pages).toBe(4);
    expect(problems.map((p) => `${p.code} ${p.route}`).sort()).toEqual([
      'TRUST_PAGE_MISSING /contact/',
      'TRUST_PAGE_MISSING /methodology/',
    ]);
  });
});
