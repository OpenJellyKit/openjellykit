import { readFileSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { createStaticServer } from '../scripts/serve.mjs';
import { findTool } from './file-support';
import { addPdfs, bookOrder, cells, make, makeBook } from './page-grid';
import {
  goOffline,
  indexNowKeyFiles,
  jpegSize,
  makeHeic,
  makePdf,
  makeWav,
  openTool,
  OUT,
  pageSavedForOffline,
  pdfPageWidths,
  pngSize,
  readDownload,
  savedEngineFiles,
  savedForOffline,
  sha256,
  watchPage,
  wavSeconds,
} from './support';

/*
 * Offline support, proved the way a person would check it: open something,
 * cut the connection, reload, and use it.
 *
 * This is the sampled version that runs with the default suite: one tool of
 * each kind, each engine, and the behaviour of the site around them. The same
 * open / disconnect / reload check for every tool route is in
 * offline-all.spec.ts (`pnpm e2e:offline`).
 */

const input = (page: Page, name: string | RegExp) => page.getByRole('textbox', { name });

async function download(page: Page, trigger: () => Promise<void>) {
  const [file] = await Promise.all([page.waitForEvent('download'), trigger()]);
  return file;
}

/** Reloads with no connection and waits for the tool to mount from saved copies. */
async function reloadOffline(page: Page): Promise<void> {
  await goOffline(page);
  await page.reload();
  await expect(page.locator('[data-tool-ready]')).toBeAttached({ timeout: 30_000 });
  await expect(page.locator('[data-offline-strip="offline"]')).toBeVisible();
}

test.describe('tools keep working with no connection', () => {
  test('a text tool that was opened reloads and runs offline', async ({ page }) => {
    const watch = watchPage(page);
    await openTool(page, 'code/json-formatter');
    expect(await savedForOffline(page)).toBe('ready');
    await expect(page.locator('[data-offline-fact]')).toHaveText('Available offline');

    await reloadOffline(page);
    await input(page, 'JSON').fill('{"b":1,"a":[true,null]}');
    await expect(input(page, 'Result')).toHaveValue(
      '{\n  "b": 1,\n  "a": [\n    true,\n    null\n  ]\n}',
    );
    watch.assertClean('json formatter, offline');
  });

  test('a library the tool had not loaded yet is there when it is needed offline', async ({
    page,
  }) => {
    const watch = watchPage(page);
    // Opened but not used: the PDF library is only imported when Merge is pressed.
    await openTool(page, 'pdf/merge-pdf');
    // The page reports pdf.js as not yet saved: the tool reaches for it only to
    // tell what kind of encrypted file it was given. Merging needs only pdf-lib.
    expect(await savedForOffline(page)).toBe('engine');

    await reloadOffline(page);
    await page.locator('input[type="file"]').setInputFiles([
      { name: 'first.pdf', mimeType: 'application/pdf', buffer: await makePdf(2, 100) },
      { name: 'second.pdf', mimeType: 'application/pdf', buffer: await makePdf(1, 500) },
    ]);
    await page.getByRole('button', { name: 'Merge PDFs' }).click();
    const result = page.getByRole('region', { name: 'Result' });
    const merged = await download(page, () =>
      result.getByRole('button', { name: 'Download first-merged.pdf' }).click(),
    );
    expect(await pdfPageWidths(await readDownload(merged))).toEqual([100, 110, 500]);
    watch.assertClean('merge pdf, offline');
  });

  test('a tool that computes in a web worker runs offline', async ({ page }) => {
    const watch = watchPage(page);
    await openTool(page, 'security/hash-generator');
    expect(await savedForOffline(page)).toBe('ready');

    await reloadOffline(page);
    await input(page, 'Text').fill('abc');
    await expect(page.getByRole('region', { name: 'Hashes' })).toContainText(sha256('abc'));
    watch.assertClean('hash generator, offline');
  });

  test('pdf.js is saved by its first run and renders offline afterwards', async ({ page }) => {
    const watch = watchPage(page);
    await openTool(page, 'pdf/pdf-to-images');
    // The page and its code are saved; the engine has not been downloaded yet.
    expect(await savedForOffline(page)).toBe('engine');
    await expect(page.locator('[data-offline-fact]')).toHaveText('Offline after first run');

    const convert = async (name: string) => {
      await page.locator('input[type="file"]').setInputFiles({
        name: `${name}.pdf`,
        mimeType: 'application/pdf',
        buffer: await makePdf(2, 100),
      });
      await page.getByRole('button', { name: 'Convert to images' }).click();
      await expect(page.getByText(/in 2 files/)).toBeVisible({ timeout: 30_000 });
    };
    await convert('online');
    // The worker fetched the rest of pdf.js (fonts, character maps) alongside.
    await expect(page.locator('[data-offline-fact="ready"]')).toBeVisible({ timeout: 60_000 });

    await reloadOffline(page);
    await convert('offline');
    await page.getByText('Show 2 files').click();
    const first = await download(page, () =>
      page.getByRole('button', { name: 'Save offline-page-01.png', exact: true }).click(),
    );
    expect(pngSize(await readDownload(first))).toEqual({ width: 200, height: 400 });
    watch.assertClean('pdf to images, offline');
  });

  test('the page organizer lays out, reorders and writes a PDF offline after one look online', async ({
    page,
  }) => {
    const watch = watchPage(page);
    await openTool(page, 'pdf/pdf-page-organizer');
    expect(await savedForOffline(page)).toBe('engine');

    // Online, the pages are only looked at: that is the run that saves pdf.js. The grid's
    // own code, the worker that writes and pdf-lib were saved with the page, unused.
    await addPdfs(page, { name: 'online.pdf', buffer: await makeBook(3) });
    await expect(page.locator('[data-thumb="ready"]')).toHaveCount(3, { timeout: 30_000 });
    await expect(page.locator('[data-offline-fact="ready"]')).toBeVisible({ timeout: 60_000 });

    await reloadOffline(page);
    await addPdfs(page, { name: 'offline.pdf', buffer: await makeBook(3) });
    await expect(page.locator('[data-thumb="ready"]')).toHaveCount(3, { timeout: 30_000 });
    await cells(page).nth(2).focus();
    await page.keyboard.press('m');
    await page.keyboard.press('Home');
    await page.keyboard.press('Enter');
    const made = await make(page, 'Make PDF', 'offline-organized.pdf');
    const saved = await download(page, () => made.click());
    expect(await bookOrder(await readDownload(saved))).toEqual([3, 1, 2]);
    watch.assertClean('page organizer, offline');
  });

  test('Tesseract is saved by its first run and reads text offline afterwards', async ({
    page,
  }) => {
    test.setTimeout(240_000);
    const watch = watchPage(page);
    await openTool(page, 'image/image-to-text');
    expect(await savedForOffline(page)).toBe('engine');

    const recognise = async (words: string) => {
      const dataUrl = await page.evaluate((line) => {
        const canvas = document.createElement('canvas');
        canvas.width = 900;
        canvas.height = 160;
        const context = canvas.getContext('2d')!;
        context.fillStyle = '#ffffff';
        context.fillRect(0, 0, canvas.width, canvas.height);
        context.fillStyle = '#000000';
        context.font = '48px Arial, Helvetica, sans-serif';
        context.fillText(line, 40, 100);
        return canvas.toDataURL('image/png');
      }, words);
      await page.locator('input[type="file"]').setInputFiles({
        name: 'scan.png',
        mimeType: 'image/png',
        buffer: Buffer.from(dataUrl.split(',')[1] ?? '', 'base64'),
      });
      const text = page.getByRole('region', { name: 'Text', exact: true });
      await expect(text).toContainText(words, { timeout: 150_000 });
    };
    await recognise('Invoice number 20417');
    await expect(page.locator('[data-offline-fact="ready"]')).toBeVisible({ timeout: 60_000 });

    await reloadOffline(page);
    await recognise('Total due 385.00');
    watch.assertClean('image to text, offline');
  });

  // No tool uses qpdf yet, so this proves the engine's half: the first request
  // for one of its files saves all of them, and they load with no connection.
  // The tool's half (its page and worker code) is what every tool page has.
  test('qpdf is saved by its first use and loads offline afterwards', async ({ page }) => {
    const watch = watchPage(page);
    await openTool(page, 'pdf/merge-pdf');
    await savedForOffline(page);
    const script = '/vendor/qpdf/qpdf.js';
    const files = [script, '/vendor/qpdf/qpdf.wasm'];
    expect(await savedEngineFiles(page, 'qpdf')).toEqual([]);

    // What the engine's worker asks for first.
    expect(await page.evaluate(async (file) => (await fetch(file)).status, script)).toBe(200);
    await expect.poll(() => savedEngineFiles(page, 'qpdf'), { timeout: 30_000 }).toEqual(files);

    await reloadOffline(page);
    const loaded = await page.evaluate(async ([script, wasm]) => {
      const program = await (await fetch(script!)).text();
      const compiled = await WebAssembly.compile(await (await fetch(wasm!)).arrayBuffer());
      return {
        script: program.includes('callMain'),
        exports: WebAssembly.Module.exports(compiled).length > 0,
      };
    }, files);
    expect(loaded).toEqual({ script: true, exports: true });
    watch.assertClean('qpdf engine, offline');
  });

  test('the MP3 encoder is saved by its first run and converts audio offline afterwards', async ({
    page,
  }) => {
    const watch = watchPage(page);
    // extract-audio-from-video defaults to WAV so it never waits for mp3.wasm before claiming offline.
    await openTool(page, 'media/extract-audio-from-video');
    expect(await savedForOffline(page)).toBe('ready');
    expect(await savedEngineFiles(page, 'mp3')).toEqual([]);

    await openTool(page, 'media/audio-to-mp3');
    expect(await savedForOffline(page)).toBe('engine');
    expect(await savedEngineFiles(page, 'mp3')).toEqual([]);

    const convert = async (name: string) => {
      await page.locator('input[type="file"]').setInputFiles({
        name: `${name}.wav`,
        mimeType: 'audio/wav',
        buffer: makeWav(1, 44_100),
      });
      await page.getByRole('button', { name: 'Convert to MP3' }).click();
      const mp3 = await download(page, () =>
        page.getByRole('button', { name: `Save ${name}.mp3`, exact: true }).click({
          timeout: 30_000,
        }),
      );
      const bytes = await readDownload(mp3);
      expect(bytes[0]).toBe(0xff);
      expect(bytes[1]! & 0xe0).toBe(0xe0);
      expect(bytes.length).toBeGreaterThan(2_000);
    };

    await convert('online');
    await expect
      .poll(() => savedEngineFiles(page, 'mp3'), { timeout: 30_000 })
      .toEqual(['/vendor/mp3/mp3.wasm']);
    await expect(page.locator('[data-offline-fact="ready"]')).toBeVisible({ timeout: 60_000 });

    await reloadOffline(page);
    await convert('offline');

    // Also verify cached /vendor/mp3/mp3.wasm and lazy MP3 worker chunks work offline inside
    // extract-audio-from-video (which was opened earlier while defaulting to WAV).
    await page.goto('/media/extract-audio-from-video/');
    await expect(page.locator('[data-tool-ready]')).toBeAttached({ timeout: 30_000 });
    await expect(page.locator('[data-offline-strip="offline"]')).toBeVisible();
    await page.getByRole('combobox', { name: 'Save as' }).selectOption('mp3');
    await page.locator('input[type="file"]').setInputFiles({
      name: 'offline-clip.mp4',
      mimeType: 'video/mp4',
      buffer: makeWav(1, 44_100),
    });
    await page.getByRole('button', { name: 'Extract audio' }).click();
    const extracted = await download(page, () =>
      page.getByRole('button', { name: 'Save offline-clip.mp3', exact: true }).click({
        timeout: 30_000,
      }),
    );
    const extractedBytes = await readDownload(extracted);
    expect(extractedBytes[0]).toBe(0xff);
    expect(extractedBytes[1]! & 0xe0).toBe(0xe0);
    expect(extractedBytes.length).toBeGreaterThan(2_000);
    watch.assertClean('Audio to MP3 & Extract Audio From Video, offline');
  });

  test('the HEIF decoder is saved by its first run and converts HEIC photos offline afterwards', async ({
    page,
  }) => {
    const watch = watchPage(page);
    await openTool(page, 'image/heic-to-jpg');
    expect(await savedForOffline(page)).toBe('engine');
    expect(await savedEngineFiles(page, 'heif')).toEqual([]);

    const convert = async (name: string) => {
      await page.locator('input[type="file"]').setInputFiles({
        name: `${name}.heic`,
        mimeType: 'image/heic',
        buffer: makeHeic(48, 32, { rotation: 90 }),
      });
      await expect(page.getByText('HEIC, 32 × 48 px')).toBeVisible({ timeout: 30_000 });
      await page.getByRole('button', { name: 'Convert images' }).click();
      const jpg = await download(page, () =>
        page.getByRole('button', { name: `Save ${name}.jpg`, exact: true }).click({
          timeout: 30_000,
        }),
      );
      expect(jpegSize(await readDownload(jpg))).toEqual({ width: 32, height: 48 });
    };

    await convert('online');
    await expect
      .poll(() => savedEngineFiles(page, 'heif'), { timeout: 30_000 })
      .toEqual(['/vendor/heif/libheif.js', '/vendor/heif/libheif.wasm']);
    await expect(page.locator('[data-offline-fact="ready"]')).toBeVisible({ timeout: 60_000 });

    await reloadOffline(page);
    await convert('offline');
    watch.assertClean('HEIC to JPG, offline');
  });

  test('a first run with no connection blames the connection, not the browser, and Try again works once online', async ({
    page,
  }) => {
    test.setTimeout(240_000);
    await openTool(page, 'image/image-to-text');
    expect(await savedForOffline(page)).toBe('engine');
    await goOffline(page);

    const dataUrl = await page.evaluate(() => {
      const canvas = document.createElement('canvas');
      canvas.width = 900;
      canvas.height = 160;
      const context = canvas.getContext('2d')!;
      context.fillStyle = '#ffffff';
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.fillStyle = '#000000';
      context.font = '48px Arial, Helvetica, sans-serif';
      context.fillText('Receipt 7731', 40, 100);
      return canvas.toDataURL('image/png');
    });
    await page.locator('input[type="file"]').setInputFiles({
      name: 'receipt.png',
      mimeType: 'image/png',
      buffer: Buffer.from(dataUrl.split(',')[1] ?? '', 'base64'),
    });
    const alert = page.getByRole('main').getByRole('alert');
    await expect(alert).toContainText(
      'This tool downloads its text-recognition engine (about 7 MB) the first time. You are offline. Connect, run it once, and it will work offline after that.',
      { timeout: 60_000 },
    );
    await expect(alert).not.toContainText('in this browser');

    await page.context().setOffline(false);
    await alert.getByRole('button', { name: 'Try again' }).click();
    await expect(page.getByRole('region', { name: 'Text', exact: true })).toContainText(
      'Receipt 7731',
      { timeout: 150_000 },
    );
  });

  // The trimmer decodes with the browser's own audio decoder, so it needs no engine download.
  test('the audio trimmer is saved by one visit and trims audio offline', async ({ page }) => {
    test.setTimeout(240_000);
    const watch = watchPage(page);
    await openTool(page, 'media/audio-trimmer');
    expect(await savedForOffline(page)).toBe('ready');

    const trim = async () => {
      await page
        .locator('input[type="file"]')
        .setInputFiles({ name: 'tone.wav', mimeType: 'audio/wav', buffer: makeWav(3) });
      await expect(page.getByText('0:03')).toBeVisible();
      await input(page, 'Start at').fill('0:01');
      await input(page, 'End at').fill('0:02');
      await page.getByRole('combobox', { name: 'Save as' }).selectOption('wav');
      await page.getByRole('button', { name: 'Trim audio' }).click();
      const trimmed = await download(page, () =>
        page
          .getByRole('button', { name: 'Save tone-trimmed.wav', exact: true })
          .click({ timeout: 150_000 }),
      );
      return wavSeconds(await readDownload(trimmed));
    };
    expect(await trim()).toBeGreaterThan(0.95);

    await reloadOffline(page);
    const seconds = await trim();
    expect(seconds).toBeGreaterThan(0.95);
    expect(seconds).toBeLessThan(1.05);
    watch.assertClean('audio trimmer, offline');
  });
});

test.describe('the site around the tools', () => {
  test('home, favorites and recent work offline after a single visit to any page', async ({
    page,
  }) => {
    const watch = watchPage(page);
    await openTool(page, 'text/word-counter');
    await savedForOffline(page);
    await goOffline(page);

    await page.goto('/');
    await expect(page.locator('h1')).toBeVisible();
    await expect(page.locator('[data-offline-strip="offline"]')).toContainText(
      'You are offline. Pages you have opened before still work.',
    );
    // In-app navigation between saved pages needs no connection either.
    await page
      .getByRole('navigation', { name: 'Your tools' })
      .getByRole('link', { name: 'Recent' })
      .click();
    await expect(page).toHaveURL(/\/recent\/$/);
    await expect(page.getByRole('link', { name: /Word & Character Counter/ })).toBeVisible();
    await page.goto('/favorites/');
    await expect(page.getByText('No favorites yet')).toBeVisible();
    watch.assertClean('shell, offline');
  });

  test('with no connection the home page still answers a query and a file, and hands the file on', async ({
    page,
  }) => {
    const watch = watchPage(page);
    // One visit to each page saves it, and with it the launcher's code. The
    // list of tools it ranks from was saved when the worker installed.
    await openTool(page, 'pdf/split-pdf');
    await savedForOffline(page);
    await page.goto('/');
    await pageSavedForOffline(page);
    await goOffline(page);
    await page.reload();

    // The hero's field first: the search index was saved with the worker too.
    const search = page.getByRole('combobox', { name: /Search \d+ tools/ });
    await search.fill('split pdf');
    await expect(
      page.getByRole('listbox', { name: 'Matching tools' }).getByRole('option').first(),
    ).toContainText('Split PDF');

    const [chooser] = await Promise.all([
      page.waitForEvent('filechooser'),
      page.getByRole('main').getByRole('button', { name: 'Choose a file' }).click(),
    ]);
    await chooser.setFiles([
      { name: 'offline.pdf', mimeType: 'application/pdf', buffer: await makePdf(2) },
    ]);
    // Answered in the page, in place of the query.
    const launcher = page.getByRole('region', { name: 'What do you want to do with offline.pdf?' });
    await expect(launcher).toBeVisible();
    await expect(search).toHaveValue('');
    await expect(launcher.locator('[data-suggestion]')).toHaveCount(3);
    // The tool whose page was saved, found by its title: which tools lead changes.
    await (await findTool(page, 'Split PDF')).locator('[data-row]').click();
    await expect(page).toHaveURL(/\/pdf\/split-pdf\/$/);
    await expect(
      page.locator('section[data-tool="pdf/split-pdf"][data-handoff-received="1"]'),
    ).toBeVisible({ timeout: 30_000 });
    watch.assertClean('the file launcher, offline');
  });

  test('saved pages keep their security headers', async ({ page }) => {
    await openTool(page, 'code/base64');
    await savedForOffline(page);
    await goOffline(page);
    const response = await page.reload();
    expect(response?.fromServiceWorker()).toBe(true);
    const headers = response?.headers() ?? {};
    expect(headers['content-security-policy']).toContain("connect-src 'self'");
    expect(headers['cross-origin-opener-policy']).toBe('same-origin');
    expect(headers['cross-origin-resource-policy']).toBe('same-origin');
  });

  test('robots.txt, the sitemap and any IndexNow key always come straight from the server', async ({
    page,
  }) => {
    const files = ['/robots.txt', '/sitemap.xml', ...indexNowKeyFiles()];
    const onDisk = (file: string) => readFileSync(path.join(OUT, file), 'utf8');

    // A page the worker controls, so every request below passes through it.
    await page.goto('/about/');
    await pageSavedForOffline(page);
    expect(await page.evaluate(() => navigator.serviceWorker.controller !== null)).toBe(true);

    for (const file of files) {
      const fetched = await page.evaluate(async (address) => {
        const response = await fetch(address);
        return { status: response.status, body: await response.text() };
      }, file);
      expect(fetched, `${file}, fetched from a page`).toEqual({ status: 200, body: onDisk(file) });
    }
    for (const file of files) {
      const response = await page.goto(file);
      expect(response?.status(), `${file}, opened`).toBe(200);
      expect(response?.fromServiceWorker(), `${file}, opened`).toBe(false);
      expect(await response?.text(), `${file}, opened`).toBe(onDisk(file));
    }

    // And the worker kept no copy that could ever stand in for one of them.
    await page.goto('/about/');
    const kept = await page.evaluate(async (paths) => {
      const found: string[] = [];
      for (const name of await caches.keys()) {
        for (const request of await (await caches.open(name)).keys()) {
          const pathname = new URL(request.url).pathname;
          if (paths.includes(pathname)) found.push(`${name}: ${pathname}`);
        }
      }
      return found;
    }, files);
    expect(kept).toEqual([]);
  });

  test('a page that was never opened says so, and lists what is saved', async ({ page }) => {
    await openTool(page, 'calc/unit-converter');
    await savedForOffline(page);
    await goOffline(page);

    await page.goto('/pdf/split-pdf/');
    await expect(page).toHaveURL(/\/pdf\/split-pdf\/$/);
    await expect(page.locator('h1')).toHaveText('Saved on this device');
    const notice = page.getByRole('main').getByRole('alert');
    await expect(notice).toContainText('This page is not saved on this device');
    await expect(notice).toContainText('/pdf/split-pdf/');

    const saved = page.getByRole('region', { name: 'Tools saved on this device' });
    await expect(saved.getByRole('link')).toHaveText(['Unit Converter']);
    await saved.getByRole('link', { name: 'Unit Converter' }).click();
    await expect(page).toHaveURL(/\/calc\/unit-converter\/$/);
    await expect(page.locator('[data-tool-ready]')).toBeAttached();

    // Following a link to an unsaved page from inside the app lands in the same place.
    await page
      .getByRole('navigation', { name: 'Breadcrumb' })
      .getByRole('link', { name: 'Calculators & Converters' })
      .click();
    await expect(page.locator('h1')).toHaveText('Saved on this device');
    await expect(page.getByRole('main').getByRole('alert')).toContainText('/calc/');
  });

  test('the offline strip appears and clears as the connection changes', async ({ page }) => {
    await page.goto('/about/');
    const strip = page.locator('[data-offline-strip]');
    await expect(strip).toBeEmpty();
    await goOffline(page);
    await expect(strip).toContainText('You are offline');
    await strip.getByRole('link', { name: 'See what is saved' }).waitFor();
    await page.context().setOffline(false);
    await expect(strip).toBeEmpty();
  });

  test('a page from a replaced deployment is told to reload, and only that page', async ({
    page,
    context,
  }) => {
    await page.goto('/about/');
    await pageSavedForOffline(page);
    const other = await context.newPage();
    await other.goto('/privacy/');
    await pageSavedForOffline(other);

    // What an open tab does after a deployment replaced its build: it asks for
    // one of its own scripts (the bundler loads chunks with script tags), and
    // the server no longer has it.
    await page.evaluate(
      () =>
        new Promise<void>((resolve) => {
          const script = document.createElement('script');
          script.src = '/_next/static/chunks/from-a-replaced-build.js';
          script.onload = () => resolve();
          script.onerror = () => resolve();
          document.head.append(script);
        }),
    );
    const strip = page.locator('[data-offline-strip="stale"]');
    await expect(strip).toContainText('A newer version of this site has been published.');
    await expect(strip.getByRole('button', { name: 'Reload to update' })).toBeVisible();
    await expect(other.locator('[data-offline-strip]')).toHaveAttribute(
      'data-offline-strip',
      'online',
    );

    await strip.getByRole('button', { name: 'Reload to update' }).click();
    await expect(page.locator('[data-offline-strip]')).toHaveAttribute(
      'data-offline-strip',
      'online',
    );
  });

  test('settings counts the offline copies and removes them', async ({ page }) => {
    await openTool(page, 'text/case-converter');
    await savedForOffline(page);
    await page.goto('/settings/');
    const row = page.getByText(/\d+ pages saved so they work without a connection/);
    await expect(row).toBeVisible();

    await page.getByRole('button', { name: 'Remove', exact: true }).click();
    await expect(page.getByText('0 pages saved so they work without a connection')).toBeVisible();
    // Nothing of the site is left in Cache Storage.
    const entries = await page.evaluate(async () => {
      let count = 0;
      for (const name of await caches.keys()) {
        if (name.startsWith('offline-')) count += (await (await caches.open(name)).keys()).length;
      }
      return count;
    });
    expect(entries).toBe(0);

    // Opening a page again starts over, including the offline page itself.
    await openTool(page, 'text/case-converter');
    await savedForOffline(page);
    await goOffline(page);
    await page.goto('/never-opened/');
    await expect(page.locator('h1')).toHaveText('Saved on this device');
  });
});

test.describe('a new deployment', () => {
  test('replaces the worker, serves fresh pages at once and keeps saved tools working', async ({
    browser,
  }) => {
    // A server of our own, so that "the next deployment" can be switched on.
    let deployment = 1;
    const server = createStaticServer({
      dir: 'out',
      rewrite(pathname, read) {
        if (deployment === 1) return undefined;
        if (pathname === '/sw.js') {
          return read()
            .toString()
            .replace(/"build":"([^"]+)"/, '"build":"$1-next"');
        }
        if (pathname === '/about/') return `${read().toString()}\n<!--deployment-2-->`;
        return undefined;
      },
    });
    await new Promise<void>((resolve) => server.listen(0, resolve));
    const origin = `http://localhost:${(server.address() as AddressInfo).port}`;
    const context = await browser.newContext();
    const page = await context.newPage();
    const build = () =>
      page.evaluate(async () => {
        const registration = await navigator.serviceWorker.ready;
        return new Promise<string>((resolve) => {
          const channel = new MessageChannel();
          channel.port1.onmessage = (event) => resolve((event.data as { build: string }).build);
          registration.active?.postMessage({ type: 'status', path: '/' }, [channel.port2]);
        });
      });

    try {
      await page.goto(`${origin}/code/uuid-generator/`);
      await savedForOffline(page);
      await page.goto(`${origin}/about/`);
      const first = await build();
      expect(await (await page.reload())!.text()).not.toContain('deployment-2');

      deployment = 2;
      // The very next load is the new page: HTML never comes from a stale copy.
      const fresh = await page.reload();
      expect(fresh?.fromServiceWorker()).toBe(true);
      expect(await fresh!.text()).toContain('deployment-2');
      // The browser found the new worker on that navigation; it takes over without a reload.
      await expect.poll(build, { timeout: 30_000 }).toBe(`${first}-next`);

      await goOffline(page);
      expect(await (await page.reload())!.text()).toContain('deployment-2');
      await page.goto(`${origin}/code/uuid-generator/`);
      await expect(page.locator('[data-tool-ready]')).toBeAttached();
      await expect(page.locator('h1')).toHaveText('UUID Generator');
    } finally {
      await context.close();
      server.closeAllConnections();
      await new Promise((resolve) => server.close(resolve));
    }
  });

  test('that upgrades an engine saves the new engine files, not the copies in the HTTP cache', async ({
    browser,
  }) => {
    // Engine files keep their address across versions and the browser may
    // cache them for a day, so the worker must not take them from that cache.
    const FILE = '/vendor/pdfjs/cmaps/78-H.bcmap';
    const NEW_BYTES = 'NEW-ENGINE-BYTES';
    let deployment = 1;
    const server = createStaticServer({
      dir: 'out',
      rewrite(pathname, read) {
        if (deployment === 1) return undefined;
        if (pathname === '/sw.js') {
          return read()
            .toString()
            .replace(/"build":"([^"]+)"/, '"build":"$1-next"')
            .replace(/"vendor":\{"version":"([^"]+)"/, '"vendor":{"version":"$1-next"');
        }
        if (pathname === FILE) return NEW_BYTES;
        return undefined;
      },
    });
    await new Promise<void>((resolve) => server.listen(0, resolve));
    const origin = `http://localhost:${(server.address() as AddressInfo).port}`;
    const context = await browser.newContext();
    const page = await context.newPage();
    const build = () =>
      page.evaluate(async () => {
        const registration = await navigator.serviceWorker.ready;
        return new Promise<string>((resolve) => {
          const channel = new MessageChannel();
          channel.port1.onmessage = (event) => resolve((event.data as { build: string }).build);
          registration.active?.postMessage({ type: 'status', path: '/' }, [channel.port2]);
        });
      });
    const fetchThroughWorker = () =>
      page.evaluate(async (file) => (await fetch(file)).text(), FILE);
    /** The file as each engine cache holds it, keyed by cache name. */
    const vendorCaches = () =>
      page.evaluate(async (file) => {
        const found: [string, string | null][] = [];
        for (const name of await caches.keys()) {
          if (!name.startsWith('offline-vendor-')) continue;
          const hit = await (await caches.open(name)).match(file);
          found.push([name, hit ? await hit.text() : null]);
        }
        return found;
      }, FILE);

    try {
      await page.goto(`${origin}/about/`);
      await pageSavedForOffline(page);
      await expect
        .poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller)))
        .toBe(true);
      const first = await build();
      const original = await fetchThroughWorker();
      expect(original).not.toBe(NEW_BYTES);
      await expect
        .poll(async () => (await vendorCaches()).map(([, body]) => body))
        .toEqual([original]);

      deployment = 2;
      await page.reload();
      await expect.poll(build, { timeout: 30_000 }).toBe(`${first}-next`);
      expect(await fetchThroughWorker()).toBe(NEW_BYTES);
      await expect
        .poll(async () => (await vendorCaches()).map(([name, body]) => [/-next$/.test(name), body]))
        .toEqual([[true, NEW_BYTES]]);
    } finally {
      await context.close();
      server.closeAllConnections();
      await new Promise((resolve) => server.close(resolve));
    }
  });
});
