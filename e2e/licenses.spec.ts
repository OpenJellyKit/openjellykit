import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { expect, test } from '@playwright/test';
import { siteConfig } from '../src/site.config';
import { sha256, watchPage } from './support';

/*
 * The licenses page and the files it points at, checked on the static export:
 * what is tested here is what a visitor is actually served.
 */

const OUT = path.resolve(import.meta.dirname, '..', 'out');

type Manifest = { files: Record<string, { size: number; sha256: string; from: string }> };

function filesUnder(dir: string, prefix = ''): string[] {
  return readdirSync(dir).flatMap((name) => {
    const relative = prefix ? `${prefix}/${name}` : name;
    return statSync(path.join(dir, name)).isDirectory()
      ? filesUnder(path.join(dir, name), relative)
      : [relative];
  });
}

test.describe('licenses page', () => {
  test('is linked from the footer of every page', async ({ page }) => {
    await page.goto('/about/');
    await page.getByRole('contentinfo').getByRole('link', { name: 'Licenses' }).click();
    await expect(page).toHaveURL(/\/licenses\/$/);
    await expect(page.locator('h1')).toHaveText('Open-source licenses');
  });

  test('lists packages with version, license and a notice file', async ({ page, request }) => {
    const watch = watchPage(page);
    await page.goto('/licenses/');
    const packages = page.getByRole('region', { name: /^Packages \(\d+\)$/ });

    for (const name of [
      'react',
      'next',
      'pdf-lib',
      'bowser',
      'xlsx',
      'scheduler',
      'codemirror',
      'hash-wasm',
      'jsonpath-plus',
    ]) {
      const cell = packages.getByRole('listitem').filter({
        has: page.getByRole('link', { name, exact: true }),
      });
      await expect(cell, name).toHaveCount(1);
      await expect(cell, name).toContainText(/\d+\.\d+\.\d+/);
      await expect(cell, name).toContainText(/MIT|Apache-2\.0/);
    }
    await expect(packages.getByRole('link', { name: 'ua-parser-js', exact: true })).toHaveCount(0);

    // A choice of licenses is stated, not hidden.
    const dompurify = packages
      .getByRole('listitem')
      .filter({ has: page.getByRole('link', { name: 'dompurify', exact: true }) });
    await expect(dompurify).toContainText('Apache-2.0 (declared as MPL-2.0 OR Apache-2.0)');

    // Data under a licence of its own is named beside the package that carries it.
    const unicodeNames = packages
      .getByRole('listitem')
      .filter({ has: page.getByRole('link', { name: 'unicode-character-name', exact: true }) });
    await expect(unicodeNames).toContainText('Unicode License v3');

    const href = await packages
      .getByRole('link', { name: 'react', exact: true })
      .getAttribute('href');
    expect(href).toMatch(/^\/notices\/react@\d+\.\d+\.\d+\.txt$/);
    const notice = await request.get(href!);
    expect(notice.status()).toBe(200);
    expect(notice.headers()['content-type']).toMatch(/^text\/plain/);
    const text = await notice.text();
    expect(text).toMatch(/^react \d+\.\d+\.\d+\nLicense: MIT\n/);
    expect(text).toContain('Copyright (c) Meta Platforms, Inc. and affiliates.');
    expect(text).toContain('Permission is hereby granted, free of charge');
    watch.assertClean('/licenses/');
  });

  test('names the code Next.js puts into the scripts, with the versions that ship', async ({
    page,
    request,
  }) => {
    // What the built scripts contain: next's own copies leave their path in
    // a chunk, React its version string, the legacy polyfills core-js's name.
    const compiled = new Set<string>();
    const versions = new Set<string>();
    const chunks = path.join(OUT, '_next', 'static');
    for (const file of filesUnder(chunks).filter((name) => name.endsWith('.js'))) {
      const source = readFileSync(path.join(chunks, file), 'utf8');
      for (const match of source.matchAll(/next\/dist\/compiled\/((?:@[\w.-]+\/)?[\w.-]+)/g))
        compiled.add(match[1]!);
      for (const match of source.matchAll(/"(\d+\.\d+\.\d+-canary-[0-9a-f]+-\d{8})"/g))
        versions.add(match[1]!);
      if (source.includes('core-js')) compiled.add('core-js');
    }
    expect([...compiled]).toEqual(expect.arrayContaining(['buffer', 'process', 'core-js']));
    expect(versions.size).toBeGreaterThan(0);

    await page.goto('/licenses/');
    const inside = page.getByRole('region', { name: /^Inside Next\.js \(\d+\)$/ });
    for (const name of [...compiled, 'react', 'react-dom', 'ieee754', 'base64-js']) {
      await expect(inside.getByRole('link', { name, exact: true }), name).toHaveCount(1);
    }
    for (const version of versions) await expect(inside).toContainText(version);
    await expect(
      inside.getByRole('listitem').filter({ has: page.getByRole('link', { name: 'ieee754' }) }),
    ).toContainText('BSD-3-Clause');

    const href = await inside
      .getByRole('link', { name: 'ieee754', exact: true })
      .getAttribute('href');
    const notice = await request.get(href!);
    expect(notice.status()).toBe(200);
    expect(await notice.text()).toContain('Copyright 2008 Fair Oaks Labs, Inc.');
  });

  test('names the fonts, the icons and the other engines', async ({ page }) => {
    await page.goto('/licenses/');
    const fonts = page.getByRole('region', { name: 'Fonts and icons' });
    await expect(fonts).toContainText(/geist \d+\.\d+\.\d+ · OFL-1\.1/);
    await expect(fonts).toContainText(/lucide-react \d+\.\d+\.\d+ · ISC/);

    const pdfjs = page.getByRole('region', { name: 'pdf.js' });
    await expect(pdfjs).toContainText(/pdfjs-dist \d+\.\d+\.\d+ · Apache-2\.0/);
    await expect(pdfjs).toContainText('GPL-2.0 with the Liberation font exception');
    const tesseract = page.getByRole('region', { name: 'Tesseract OCR, compiled to WebAssembly' });
    await expect(tesseract).toContainText(/tesseract\.js-core \d+\.\d+\.\d+ · Apache-2\.0/);
    await expect(tesseract).toContainText('Leptonica');
  });

  test('names the qpdf build, its source and every library inside it', async ({ page }) => {
    await page.goto('/licenses/');
    const qpdf = page.getByRole('region', { name: 'qpdf, compiled to WebAssembly' });
    await expect(qpdf).toContainText('@neslinesli93/qpdf-wasm 0.3.1 · ISC');
    await expect(qpdf).toContainText('a9a7f0aafa4ce373517fcdb3999e6311e76490c0');
    await expect(qpdf).toContainText('not an external crypto library');
    for (const [library, license, commit] of [
      ['qpdf', 'Apache-2.0', '856d32c610334855d30e96d25eb5f9636fb62f08'],
      ['zlib', 'Zlib', '21767c654d31d2dccdde4330529775c6c5fd5389'],
      ['libjpeg-turbo', 'IJG AND BSD-3-Clause', '7aa2a898c564041a24b09d0a6e780aaa632d08d3'],
    ] as const) {
      const cell = qpdf
        .getByRole('listitem')
        .filter({ has: page.getByText(library, { exact: true }) });
      await expect(cell, library).toContainText(license);
      await expect(cell, library).toContainText(commit);
    }
  });

  test('says what the LGPL asks of each library it serves as a separate file', async ({ page }) => {
    await page.goto('/licenses/');
    const lgpl = page.getByRole('region', { name: 'Libraries under the GNU LGPL' });
    await expect(lgpl).toContainText(
      'served from this site as its own file, exactly as its package publishes it',
    );
    await expect(lgpl).toContainText('it can be replaced');
    const manifest = JSON.parse(
      readFileSync(path.join(OUT, 'vendor', 'manifest.json'), 'utf8'),
    ) as Manifest;
    for (const [heading, file, expected] of [
      [
        'LAME',
        'mp3/mp3.wasm',
        [
          'LAME 3.100',
          'LGPL-2.0-or-later',
          'Copyright (c) 1999 Mark Taylor',
          '98db548e8e851defbba3184125ce10725355c332',
          'wasm-media-encoders 0.7.0',
        ],
      ],
      [
        'libheif and libde265 (HEVC decoder)',
        'heif/libheif.wasm',
        [
          'libheif 1.23.5',
          'libde265 (HEVC decoder) 1.0.15',
          'LGPL-3.0-or-later',
          'Copyright (c) 2017-2025 Dirk Farin',
          'Copyright (c) 2013-2014 struktur AG, Dirk Farin',
          'tag v1.23.5',
          'tag v1.0.15',
        ],
      ],
    ] as const) {
      const library = lgpl.getByRole('region', { name: heading, exact: true });
      for (const text of expected) await expect(library, text).toContainText(text);
      // The checksum shown is that of the file served.
      await expect(library).toContainText(manifest.files[file]!.sha256);
      const texts = await library
        .locator('a[href$=".txt"]')
        .evaluateAll((links) => links.map((link) => link.getAttribute('href')));
      const bodies = texts.map((href) =>
        readFileSync(path.join(OUT, ...href!.slice(1).split('/')), 'utf8'),
      );
      expect(bodies.join('\n'), heading).toMatch(/GNU LESSER GENERAL PUBLIC LICENSE\s+Version 3/);
      expect(bodies.join('\n'), heading).toMatch(/GNU GENERAL PUBLIC LICENSE\s+Version 3/);
    }
  });

  test('every license file it links to on this site is served as readable text', async ({
    page,
    request,
  }) => {
    await page.goto('/licenses/');
    const hrefs = await page
      .locator('main a[href^="/notices/"], main a[href^="/vendor/"]')
      .evaluateAll((links) => [...new Set(links.map((link) => link.getAttribute('href') ?? ''))]);
    // One per package, plus the engines' files, the combined file and the manifest.
    expect(hrefs.length).toBeGreaterThan(250);

    for (const href of hrefs) {
      const response = await request.get(href);
      expect(response.status(), href).toBe(200);
      const type = response.headers()['content-type'];
      if (href.endsWith('.json')) expect(type, href).toMatch(/json/);
      else expect(type, href).toMatch(/^text\/plain/);
      expect((await response.body()).length, href).toBeGreaterThan(200);
    }
  });

  test('keeps the license text out of the page and out of every other page', async ({ page }) => {
    const requests: string[] = [];
    page.on('request', (request) => requests.push(new URL(request.url()).pathname));
    await page.goto('/licenses/');
    await page.waitForLoadState('networkidle');
    // Nothing under /notices/ or /vendor/ is fetched until a visitor asks for it.
    expect(requests.filter((url) => /^\/(notices|vendor)\//.test(url))).toEqual([]);

    const html = readFileSync(path.join(OUT, 'licenses', 'index.html'), 'utf8');
    expect(html).not.toMatch(/Permission is hereby granted|TERMS AND CONDITIONS/);
    expect(html.length).toBeLessThan(700_000);

    // The only trace on other pages is a link: the footer's, on the about page also the one in
    // its paragraph on who maintains the site, and on the home page the one in its open-source
    // section.
    const licenseLinks = {
      'index.html': siteConfig.repoUrl ? 2 : 1,
      'about/index.html': 2,
      'code/json-formatter/index.html': 1,
    };
    for (const [other, links] of Object.entries(licenseLinks)) {
      const source = readFileSync(path.join(OUT, other), 'utf8');
      expect(source, other).not.toContain('/notices/');
      expect(source, other).not.toContain('GPL');
      expect(source.match(/href="\/licenses\/"/g) ?? [], other).toHaveLength(links);
    }
    // Nor does any other page fetch the licenses page's data in the background,
    // as a prefetching link in the footer would once it scrolled into view.
    for (const other of ['/', '/about/', '/code/json-formatter/']) {
      requests.length = 0;
      await page.goto(other);
      await page.getByRole('contentinfo').scrollIntoViewIfNeeded();
      await page.waitForLoadState('networkidle');
      expect(
        requests.filter((url) => url.startsWith('/licenses/')),
        other,
      ).toEqual([]);
    }

    // And no script bundle carries a license text or the report.
    const chunks = path.join(OUT, '_next', 'static');
    for (const file of filesUnder(chunks).filter((name) => name.endsWith('.js'))) {
      const source = readFileSync(path.join(chunks, file), 'utf8');
      expect(source, file).not.toContain('THIRD-PARTY-NOTICES');
      expect(source, file).not.toContain('github.com/neslinesli93/qpdf-wasm');
    }
  });
});

test.describe('bowser, the MIT user-agent parser that replaced ua-parser-js', () => {
  /*
   * Loads bowser's ES module directly from the site's own origin on a real
   * page under the production headers: if the library needed eval, inline
   * workers or anything else the content security policy forbids, the import
   * would fail here.
   */
  test('loads and parses under the production content security policy', async ({ page }) => {
    const source = readFileSync(
      path.resolve(import.meta.dirname, '..', 'node_modules', 'bowser', 'bowser.mjs'),
      'utf8',
    );
    await page.route('**/__csp-check/bowser.mjs', (route) =>
      route.fulfill({ status: 200, contentType: 'text/javascript', body: source }),
    );
    const watch = watchPage(page);
    const response = await page.goto('/about/');
    const policy = response?.headers()['content-security-policy'] ?? '';
    expect(policy).toContain("script-src 'self'");
    // 'wasm-unsafe-eval' is allowed for the engines; plain eval is not.
    expect(policy).not.toContain(" 'unsafe-eval'");

    const result = await page.evaluate(async () => {
      const violations: string[] = [];
      document.addEventListener('securitypolicyviolation', (event) =>
        violations.push(`${event.violatedDirective} ${event.blockedURI}`),
      );
      type BowserModule = {
        parse: (ua: string) => {
          browser: { name?: string; version?: string };
          os: { name?: string };
          engine: { name?: string };
          platform: { type?: string };
        };
        getParser: (ua: string) => { satisfies: (check: Record<string, string>) => boolean };
      };
      const bowser = (await import('/__csp-check/bowser.mjs' as string)) as BowserModule;
      const safari =
        'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1';
      return {
        parsed: bowser.parse(safari),
        modern: bowser.getParser(navigator.userAgent).satisfies({ chrome: '>=100' }),
        violations,
      };
    });

    expect(result.parsed.browser).toEqual({ name: 'Safari', version: '17.5' });
    expect(result.parsed.os.name).toBe('iOS');
    expect(result.parsed.engine.name).toBe('WebKit');
    expect(result.parsed.platform.type).toBe('mobile');
    expect(result.modern).toBe(true);
    expect(result.violations).toEqual([]);
    watch.assertClean('bowser under the CSP');
  });
});

test.describe('vendored engines', () => {
  const manifest = JSON.parse(
    readFileSync(path.join(OUT, 'vendor', 'manifest.json'), 'utf8'),
  ) as Manifest;

  test('every file under /vendor/ is in the manifest and matches its SHA-256', () => {
    const served = filesUnder(path.join(OUT, 'vendor'))
      .filter((file) => file !== 'manifest.json')
      .sort();
    expect(served).toEqual(Object.keys(manifest.files).sort());
    for (const [file, entry] of Object.entries(manifest.files)) {
      const bytes = readFileSync(path.join(OUT, 'vendor', file));
      expect(bytes.length, file).toBe(entry.size);
      expect(sha256(bytes), file).toBe(entry.sha256);
    }
  });

  test('the manifest served is the one committed to the repository', async ({ request }) => {
    const response = await request.get('/vendor/manifest.json');
    expect(response.status()).toBe(200);
    expect(await response.text()).toBe(
      readFileSync(path.resolve(OUT, '..', 'vendor-manifest.json'), 'utf8'),
    );
  });

  test('each engine folder carries its license file', async ({ request }) => {
    for (const file of [
      '/vendor/pdfjs/LICENSE.txt',
      '/vendor/pdfjs/standard_fonts/LICENSE_LIBERATION.txt',
      '/vendor/pdfjs/wasm/LICENSE_OPENJPEG.txt',
      '/vendor/qpdf/LICENSE.txt',
      '/vendor/qpdf/third-party/qpdf/LICENSE.txt',
      '/vendor/qpdf/third-party/libjpeg-turbo/LICENSE.md.txt',
      '/vendor/mp3/LICENSE.txt',
      '/vendor/mp3/LGPL-3.0.txt',
      '/vendor/mp3/GPL-3.0.txt',
      '/vendor/mp3/third-party/lame/COPYING.txt',
      '/vendor/heif/LICENSE.txt',
      '/vendor/heif/third-party/libheif/COPYING.txt',
      '/vendor/heif/third-party/libde265/COPYING.txt',
      '/vendor/tesseract/LICENSE.txt',
      '/vendor/tesseract/core/LICENSE.txt',
      '/vendor/tesseract/core/third-party/leptonica/leptonica-license.txt',
      '/vendor/tesseract/lang/LICENSE.txt',
    ]) {
      const response = await request.get(file);
      expect(response.status(), file).toBe(200);
      expect(response.headers()['content-type'], file).toMatch(/^text\/plain/);
    }
  });
});
