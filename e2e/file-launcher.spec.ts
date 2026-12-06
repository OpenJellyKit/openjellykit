import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import type { Page, Request } from '@playwright/test';
import {
  appReady,
  chooseFiles,
  dragOver,
  dropOn,
  dropTransfer,
  findTool,
  launcher,
  launcherDialog,
  launcherRegion,
  openWith,
  pasteFiles,
  pasteText,
  suggestionFor,
  suggestions,
  textFile,
  toolOf,
  transferOf,
  type TestFile,
} from './file-support';
import {
  expect,
  expectAccessible,
  expectNoSidewaysScroll,
  jpegSize,
  makeHeic,
  makePdf,
  makePng,
  savedFile,
  test,
  toolReady,
  watchPage,
} from './support';

/*
 * The file-first launcher, end to end, in every browser the site supports:
 * give the site a file by any route and be offered the tools that fit, then
 * land in the chosen tool with the file already there.
 *
 * A real drag from the desktop and a real system paste cannot be automated;
 * the events are built in the page with real File objects (see file-support).
 * What that cannot show (touch targets under a real thumb, the iOS photo
 * picker handing over converted copies) is on the manual checklist in
 * docs/ARCHITECTURE.md.
 */

const PDF = 'application/pdf';
const pdf = async (name = 'report.pdf', pages = 2): Promise<TestFile> => ({
  name,
  mimeType: PDF,
  buffer: await makePdf(pages),
});
const png = (name = 'photo.png', width = 320, height = 200): TestFile => ({
  name,
  mimeType: 'image/png',
  buffer: makePng(width, height),
});
const lockedPdf = (): TestFile =>
  textFile(
    'locked.pdf',
    '%PDF-1.7\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n2 0 obj\n<< /Type /Pages /Count 4 /Kids [] >>\nendobj\ntrailer\n<< /Root 1 0 R /Encrypt 9 0 R >>\n%%EOF\n',
    PDF,
  );

const surface = (page: Page) => page.locator('#file-drop');
/** Waits for the launcher to finish fading in: a colour read mid-fade is not the colour shown. */
const settled = (page: Page) =>
  launcher(page).evaluate((frame) =>
    // Its rows arrive one after another, a moment after the panel itself.
    Promise.all(frame.getAnimations({ subtree: true }).map((animation) => animation.finished)).then(
      () => undefined,
    ),
  );
const tray = (page: Page) =>
  page.getByRole('button', { name: /ready\. Open the file launcher\.$/ });
const received = (page: Page, tool: string) =>
  page.locator(`section[data-tool="${tool}"]`).getAttribute('data-handoff-received');

test.describe('drop anywhere', () => {
  test('the home page answers a drag, then offers the tools that fit', async ({ page }) => {
    const watch = watchPage(page);
    await page.goto('/');
    await expect(surface(page)).toBeHidden();

    await dragOver(page, 'h1', [await pdf()]);
    await expect(surface(page)).toBeVisible();
    // Here the hero is the drop target and says what will happen; the surface frames the window.
    await expect(page.locator('[data-hero] [data-drop-kind]')).toBeVisible();
    await expect(surface(page).getByText('Drop anywhere on this page.')).toBeVisible();
    await expect(surface(page)).toContainText('Nothing is uploaded');
    // Decoration for something only a pointer can do: hidden from assistive technology.
    await expect(surface(page)).toHaveAttribute('aria-hidden', 'true');

    await dropOn(page, 'h1', [await pdf('annual-report.pdf', 3)]);
    await expect(surface(page)).toBeHidden();
    // Answered in the page, under the hero: no dialog takes the page away.
    await expect(launcherRegion(page)).toBeVisible();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(launcher(page).getByRole('heading', { level: 2 })).toHaveText(
      'What do you want to do with annual-report.pdf?',
    );
    await expect(launcher(page)).toContainText('PDF document · PDF 1.7 · ');
    const offered = await suggestions(page);
    expect(offered).toHaveLength(3);
    expect(offered).toContain('Compress (Compress PDF)');
    await expectNoSidewaysScroll(page, 'launcher open');
    watch.assertClean('dropping a file on the home page');
  });

  test('dropping a HEIC photo offers HEIC to JPG first and hands it off ready to convert', async ({
    page,
  }) => {
    const watch = watchPage(page);
    await page.goto('/');
    await dropOn(page, 'h1', [
      { name: 'iphone.heic', mimeType: 'image/heic', buffer: makeHeic(48, 32, { rotation: 90 }) },
    ]);
    await expect(launcherRegion(page)).toBeVisible();
    await expect(launcher(page).getByRole('heading', { level: 2 })).toHaveText(
      'What do you want to do with iphone.heic?',
    );
    const offered = await suggestions(page);
    expect(offered[0]).toBe('Convert to JPG (HEIC to JPG Converter)');

    await suggestionFor(page, 'image/heic-to-jpg').click();
    await expect(page).toHaveURL(/\/image\/heic-to-jpg\/$/);
    await toolReady(page);
    await expect(page.getByText('HEIC, 32 × 48 px')).toBeVisible({ timeout: 30_000 });
    await page.getByRole('button', { name: 'Convert images' }).click();
    const jpg = await savedFile(page, () =>
      page.getByRole('button', { name: 'Save iphone.jpg', exact: true }).click({ timeout: 30_000 }),
    );
    expect(jpegSize(jpg.bytes)).toEqual({ width: 32, height: 48 });
    watch.assertClean('dropping a HEIC photo on the home page');
  });

  test('the surface goes away when the drag ends without a drop', async ({ page }) => {
    await page.goto('/');
    await appReady(page);
    // Looked at in the same breath as the drag: it is meant to be gone again shortly.
    const shown = await page.evaluate(() => {
      const dataTransfer = new DataTransfer();
      dataTransfer.items.add(new File(['x'], 'a.txt'));
      document
        .querySelector('h1')
        ?.dispatchEvent(
          new DragEvent('dragover', { dataTransfer, bubbles: true, cancelable: true }),
        );
      return document.getElementById('file-drop')?.hidden === false;
    });
    expect(shown).toBe(true);
    // No more dragover events arrive once the file has left the window.
    await expect(surface(page)).toBeHidden({ timeout: 3000 });
    await expect(launcher(page)).toBeHidden();
  });

  test('a drag that carries no files is not ours', async ({ page }) => {
    await page.goto('/');
    await appReady(page);
    await page.evaluate(() => {
      const dataTransfer = new DataTransfer();
      dataTransfer.setData('text/plain', 'dragged text');
      document
        .querySelector('h1')
        ?.dispatchEvent(new DragEvent('dragover', { dataTransfer, bubbles: true }));
    });
    await expect(surface(page)).toBeHidden();
  });

  for (const route of ['/pdf/', '/about/', '/settings/']) {
    test(`works on ${route}`, async ({ page }) => {
      await page.goto(route);
      await dragOver(page, 'h1', [png('diagram.png')]);
      await expect(
        surface(page).getByText('Nothing is uploaded. Files stay on this device.'),
      ).toBeVisible();
      await dropOn(page, 'h1', [png('diagram.png')]);
      await expect(launcherDialog(page)).toBeVisible();
      await expect(launcher(page).getByRole('heading', { level: 2 })).toHaveText(
        'What do you want to do with diagram.png?',
      );
      expect((await suggestions(page))[0]).toBe('Compress (Image Compressor & Converter)');
    });
  }
});

test.describe('on a tool page', () => {
  test('a drop anywhere on the page goes to the tool', async ({ page }) => {
    const watch = watchPage(page);
    await page.goto('/pdf/merge-pdf/');
    await toolReady(page);

    await dragOver(page, 'h1', [await pdf()]);
    await expect(surface(page)).toContainText('Drop to use in Merge PDF');
    await expect(surface(page)).toContainText('Or drop here to see every tool that takes it');

    await dropOn(page, 'h1', [await pdf('first.pdf'), await pdf('second.pdf')]);
    const tool = page.locator('section[data-tool]');
    await expect(tool.getByText('first.pdf')).toBeVisible();
    await expect(tool.getByText('second.pdf')).toBeVisible();
    await expect(page.getByText('Added 2 files to Merge PDF.')).toBeVisible();
    await expect(launcher(page)).toBeHidden();
    watch.assertClean('dropping on a tool page');
  });

  test('the strip at the bottom asks for the launcher instead', async ({ page }) => {
    await page.goto('/pdf/merge-pdf/');
    await toolReady(page);
    const one = await pdf('contract.pdf');
    await dragOver(page, 'h1', [one]);
    await dropOn(page, '[data-drop-find]', [one]);
    await expect(launcher(page)).toBeVisible();
    await expect(page.locator('section[data-tool]').getByText('contract.pdf')).toHaveCount(0);
  });

  test('choosing the tool whose page this is puts the file straight in', async ({ page }) => {
    await page.goto('/pdf/rotate-pdf/');
    await toolReady(page);
    const one = await pdf('stay-here.pdf');
    await dragOver(page, 'h1', [one]);
    await dropOn(page, '[data-drop-find]', [one]);
    await launcher(page).getByRole('searchbox').fill('Rotate PDF');
    await launcher(page).locator('[data-found] [data-row]').first().click();
    await expect(launcher(page)).toBeHidden();
    await expect(page).toHaveURL(/\/pdf\/rotate-pdf\/$/);
    await expect(page.locator('section[data-tool]').getByText('stay-here.pdf')).toBeVisible();
    // Handed over, so no longer waiting.
    await expect(tray(page)).toHaveCount(0);
  });

  test('a drop on the tool’s own drop area is left to the tool', async ({ page }) => {
    await page.goto('/pdf/merge-pdf/');
    await toolReady(page);
    await dropOn(page, '[data-dropzone]', [await pdf('direct.pdf')]);
    await expect(page.locator('section[data-tool]').getByText('direct.pdf')).toBeVisible();
    // Taken once, by the tool: the page said nothing of its own.
    await expect(page.getByText(/^Added 1 file to/)).toHaveCount(0);
    await expect(launcher(page)).toBeHidden();
  });

  test('a drop on a drop area of the tool’s own making is the tool’s, once', async ({ page }) => {
    // This tool reads folders, with a drop area of its own instead of the shared one.
    await page.goto('/files/folder-size-analyzer/');
    await toolReady(page);
    const tool = page.locator('section[data-tool]');
    await dropOn(page, 'section[data-tool] div:has(> input[webkitdirectory])', [
      png('a.png'),
      png('b.png'),
    ]);
    // The tool took the drop itself. Safari's engine will not read the entries of a
    // drop built in a test, and the tool says so: either way it was the tool that answered.
    await expect(tool.getByText(/ in 2 files and |could not read them: 2/)).toBeVisible();
    // A drop beside it does come through the page, after the first in the same queue:
    // had the page taken the first drop as well, it would have said so before this.
    await dropOn(page, 'h1', [png('later.png')]);
    await expect(page.getByText('Added 1 file to Folder Size Analyzer.')).toBeVisible();
    await expect(page.getByText('Added 2 files to Folder Size Analyzer.')).toHaveCount(0);
    await expect(launcher(page)).toBeHidden();
  });

  test('what the tool cannot take opens the launcher, saying why', async ({ page }) => {
    await page.goto('/code/json-formatter/');
    await toolReady(page);
    await dropOn(page, 'h1', [png('chart.png')]);
    await expect(launcher(page)).toContainText(
      'JSON Formatter & Validator does not take this. Here is what does.',
    );
    expect((await suggestions(page))[0]).toBe('Compress (Image Compressor & Converter)');
  });

  test('a mixed drop is shared out: the tool takes its part, the launcher gets the rest', async ({
    page,
  }) => {
    await page.goto('/pdf/merge-pdf/');
    await toolReady(page);
    await dropOn(page, 'h1', [await pdf('a.pdf'), png('b.png'), await pdf('c.pdf')]);
    const tool = page.locator('section[data-tool]');
    await expect(launcher(page)).toContainText(
      'Merge PDF took 2 files. Here is what fits the rest.',
    );
    await expect(launcher(page).getByRole('heading', { level: 2 })).toHaveText(
      'What do you want to do with b.png?',
    );
    await page.keyboard.press('Escape');
    await expect(tool.getByText('a.pdf')).toBeVisible();
    await expect(tool.getByText('c.pdf')).toBeVisible();
  });

  test('a pasted file goes to the tool, exactly once', async ({ page }) => {
    await page.goto('/pdf/merge-pdf/');
    await toolReady(page);
    await pasteFiles(page, [await pdf('pasted.pdf')]);
    await expect(page.locator('section[data-tool]').getByText('pasted.pdf')).toHaveCount(1);
    await expect(launcher(page)).toBeHidden();
  });

  test('a file a drop area refuses can be taken to a tool that fits', async ({ page }) => {
    await page.goto('/pdf/merge-pdf/');
    await toolReady(page);
    await dropOn(page, '[data-dropzone]', [png('wrong.png')]);
    const notice = page.getByRole('main').getByRole('alert');
    await expect(notice).toContainText('wrong.png was not added');
    await notice.getByRole('button', { name: 'Find a tool for it' }).click();
    await expect(launcher(page).getByRole('heading', { level: 2 })).toHaveText(
      'What do you want to do with wrong.png?',
    );
  });

  test('text pasted beside a text tool’s field goes into the field', async ({ page }) => {
    await page.goto('/code/json-formatter/');
    await toolReady(page);
    await page.locator('h1').click();
    await pasteText(page, '{"pasted":true}');
    await expect(page.getByRole('textbox', { name: 'JSON', exact: true })).toHaveValue(
      '{"pasted":true}',
    );
    await expect(launcher(page)).toBeHidden();
  });

  test('a paste into a field is the field’s own business', async ({ page }) => {
    await page.goto('/code/json-formatter/');
    await toolReady(page);
    await page.getByRole('textbox', { name: 'JSON', exact: true }).focus();
    const taken = await pasteText(page, 'typed by hand');
    expect(taken, 'the page must not take a paste aimed at a field').toBe(false);
    await expect(launcher(page)).toBeHidden();
  });
});

test.describe('on the page of a tool that is busy', () => {
  // The engine is fetched by the page, not handed over by the worker that saves pages for offline use.
  test.use({ serviceWorkers: 'block' });

  test('a drop is kept waiting, and the tool is not said to refuse it', async ({ page }) => {
    await page.goto('/pdf/pdf-to-images/');
    await toolReady(page);
    // The engine never arrives, so the run never ends: the tool stays busy.
    await page.route('**/vendor/pdfjs/**', () => undefined);
    const input = page.locator('section[data-tool] input[type="file"]');
    await input.setInputFiles(await pdf('first.pdf'));
    await page.getByRole('button', { name: 'Convert to images' }).click();
    await expect(input).toBeDisabled();

    await dropOn(page, 'h1', [await pdf('second.pdf')]);
    await expect(launcher(page)).toContainText(
      'PDF to Images is busy and cannot take files right now. They are kept here: choose it again when it is done, or pick another tool.',
    );
    await expect(launcher(page)).not.toContainText('does not take this');
    await expect(launcher(page)).toContainText('second.pdf');
    // Closing loses nothing: the file waits under the header's chip.
    await page.keyboard.press('Escape');
    await expect(tray(page)).toHaveAccessibleName('1 file ready. Open the file launcher.');
    await expect(page.locator('section[data-tool]').getByText('first.pdf')).toBeVisible();
  });
});

test.describe('on the page of a tool that is still loading', () => {
  // Scripts come from the network, where the test can hold them back.
  test.use({ serviceWorkers: 'block' });

  test('a drop waits for the tool, and is not said to be refused', async ({ page }) => {
    // What a page needs without any tool: the page itself, the file layer and the launcher.
    const seen: string[] = [];
    const record = (request: Request) => seen.push(request.url());
    page.on('request', record);
    await page.goto('/about/');
    await dropOn(page, 'h1', [png('warm-up.png')]);
    await expect(launcher(page)).toBeVisible();
    await page.waitForLoadState('networkidle');
    page.off('request', record);
    const common = new Set(seen);

    // The page's own scripts, named in its HTML, load as usual: they make the page work.
    const html = await (await page.request.get('/pdf/merge-pdf/')).text();
    for (const [, src] of html.matchAll(/src="([^"]+\.js)"/g)) {
      if (src) common.add(new URL(src, page.url()).href);
    }
    // What the page asks for later, the tool's own code among it, waits for a signal.
    let release: () => void = () => undefined;
    const released = new Promise<void>((resolve) => (release = resolve));
    await page.route(
      (url) => url.pathname.startsWith('/_next/static/chunks/') && !common.has(url.href),
      async (route) => {
        await released;
        await route.continue();
      },
    );
    await page.goto('/pdf/merge-pdf/', { waitUntil: 'domcontentloaded' });
    // The page's file listener is up: a drag is answered.
    await expect(async () => {
      await dragOver(page, 'h1', [png('probe.png')]);
      await expect(surface(page)).toBeVisible({ timeout: 200 });
    }).toPass();
    await expect(page.locator('[data-tool-ready]')).toHaveCount(0);

    await dropOn(page, 'h1', [await pdf('early.pdf')]);
    release();
    await expect(page.locator('section[data-tool]').getByText('early.pdf')).toBeVisible();
    await expect(page.getByText('Added 1 file to Merge PDF.')).toBeVisible();
    await expect(launcher(page)).toBeHidden();
  });
});

test.describe('the picker, the shortcut and paste', () => {
  test('“Choose a file” on the home page opens the launcher, and choosing a tool hands the files over', async ({
    page,
  }) => {
    const watch = watchPage(page);
    await page.goto('/');
    await appReady(page);
    const main = page.getByRole('main');
    const [chooser] = await Promise.all([
      page.waitForEvent('filechooser'),
      main.getByRole('button', { name: 'Choose a file' }).click(),
    ]);
    expect(chooser.isMultiple()).toBe(true);
    await chooser.setFiles([await pdf('one.pdf'), await pdf('two.pdf'), await pdf('three.pdf')]);

    await expect(launcher(page).getByRole('heading', { level: 2 })).toHaveText(
      'What do you want to do with these 3 PDF documents?',
    );
    expect(await suggestions(page)).toContain('Merge (Merge PDF)');
    await suggestionFor(page, 'pdf/merge-pdf').click();

    await expect(page).toHaveURL(/\/pdf\/merge-pdf\/$/);
    await expect.poll(() => received(page, 'pdf/merge-pdf')).toBe('3');
    const tool = page.locator('section[data-tool]');
    for (const name of ['one.pdf', 'two.pdf', 'three.pdf'])
      await expect(tool.getByText(name)).toBeVisible();
    await expect(page.getByText('Opened 3 files in Merge PDF.')).toBeVisible();
    // Everything was handed over: nothing is left waiting, nothing in the address.
    await expect(tray(page)).toHaveCount(0);
    expect(new URL(page.url()).hash).toBe('');
    watch.assertClean('handing three PDFs to Merge PDF');
  });

  test('the header button is on every page, and the palette has the command', async ({ page }) => {
    await page.goto('/about/');
    await chooseFiles(page, [png()]);
    await expect(launcher(page)).toBeVisible();
    await page.keyboard.press('Escape');

    await page.keyboard.press('ControlOrMeta+k');
    const palette = page.getByRole('dialog', { name: 'Search tools' });
    await expect(palette).toBeVisible();
    await palette.locator('input[type="file"]').setInputFiles([png('from-palette.png')]);
    await expect(palette).toBeHidden();
    await expect(launcher(page).getByRole('heading', { level: 2 })).toHaveText(
      'What do you want to do with from-palette.png?',
    );
  });

  test('Ctrl or Cmd+O opens the picker', async ({ page }) => {
    await page.goto('/pdf/');
    await appReady(page);
    await page.locator('h1').click();
    const [chooser] = await Promise.all([
      page.waitForEvent('filechooser'),
      page.keyboard.press('ControlOrMeta+o'),
    ]);
    await chooser.setFiles([png('by-shortcut.png')]);
    await expect(launcher(page)).toBeVisible();
  });

  test('the shortcut is left alone in a field', async ({ page }) => {
    // What the browser then does with the key is its own affair.
    await page.goto('/');
    await appReady(page);
    await page.getByRole('combobox').focus();
    const handled = await page.evaluate(() => {
      const event = new KeyboardEvent('keydown', {
        key: 'o',
        ctrlKey: true,
        bubbles: true,
        cancelable: true,
      });
      document.activeElement?.dispatchEvent(event);
      return event.defaultPrevented;
    });
    expect(handled).toBe(false);
  });

  test('a pasted image gets a name that says when, and is offered image tools', async ({
    page,
  }) => {
    await page.goto('/');
    await pasteFiles(page, [png('image.png')]);
    await expect(launcher(page).getByRole('heading', { level: 2 })).toHaveText(
      /^What do you want to do with pasted-image-\d{4}-\d{2}-\d{2}-\d{4}\.png\?$/,
    );
    expect((await suggestions(page))[0]).toBe('Compress (Image Compressor & Converter)');
  });

  test('pasted JSON is offered the JSON tools, and arrives in the one chosen', async ({ page }) => {
    await page.goto('/about/');
    await pasteText(page, '{"name":"Ada","langs":["en","fr"]}');
    await expect(launcher(page).getByRole('heading', { level: 2 })).toHaveText(
      'What do you want to do with this text?',
    );
    await expect(launcher(page)).toContainText('Looks like JSON. 34 characters.');
    expect(await suggestions(page)).toContain('Format (JSON Formatter & Validator)');
    // It could also be worked on as a file.
    await expect(launcher(page)).toContainText('Or work on it as a file (pasted-text.json)');

    await suggestionFor(page, 'code/json-formatter').click();
    await expect(page).toHaveURL(/\/code\/json-formatter\/$/);
    await expect(page.getByRole('textbox', { name: 'JSON', exact: true })).toHaveValue(
      '{"name":"Ada","langs":["en","fr"]}',
    );
    expect(new URL(page.url()).hash).toBe('');
  });

  test('pasted text can be handed to a file tool as a file', async ({ page }) => {
    await page.goto('/about/');
    await pasteText(page, 'name,age\nAda,36\nAlan,41\n');
    await expect(launcher(page)).toContainText('Looks like a table.');
    const asFile = launcher(page).locator('section', {
      hasText: 'Or work on it as a file (pasted-text.csv)',
    });
    await asFile.locator('[data-row]').first().click();
    await expect(page.locator('section[data-tool][data-handoff-received="1"]')).toBeVisible();
    // The text has been used: nothing is left waiting.
    await expect(page.getByRole('button', { name: /^Pasted text ready/ })).toHaveCount(0);
  });

  test('a pasted link is recognised, and nothing is fetched', async ({ page }) => {
    const requests: string[] = [];
    await page.goto('/about/');
    page.on('request', (request) => requests.push(request.url()));
    await pasteText(page, 'https://files.example.org/report.pdf?utm_source=mail');
    await expect(launcher(page)).toContainText('Looks like a link.');
    await expect(launcher(page)).toContainText(
      'Links are not downloaded: this site never fetches anything.',
    );
    await expect(launcher(page).locator('[data-suggestion]').first()).toBeVisible();
    expect(requests.filter((url) => url.includes('example.org'))).toEqual([]);
  });

  test('a pasted token is offered the decoder', async ({ page }) => {
    const part = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');
    await page.goto('/about/');
    await pasteText(
      page,
      `${part({ alg: 'HS256', typ: 'JWT' })}.${part({ sub: '42' })}.c2lnbmF0dXJl`,
    );
    await expect(launcher(page)).toContainText('Looks like a JSON Web Token.');
    expect(await suggestions(page)).toContainEqual(expect.stringMatching(/^Decode token/));
  });
});

test.describe('the launcher', () => {
  test('is fully usable from the keyboard', async ({ page }) => {
    await page.goto('/about/');
    await appReady(page);
    const opener = page.getByRole('button', { name: 'Open a file' });
    await opener.focus();
    await expect(opener).toBeFocused();
    const [chooser] = await Promise.all([page.waitForEvent('filechooser'), opener.press('Enter')]);
    await chooser.setFiles([await pdf('keys.pdf')]);

    // Focus lands on the best suggestion once there is one.
    const first = launcher(page).locator('[data-suggestion="1"]');
    await expect(first).toBeFocused();
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('ArrowDown');
    await expect(launcher(page).locator('[data-suggestion="3"]')).toBeFocused();
    await page.keyboard.press('ArrowUp');
    await expect(launcher(page).locator('[data-suggestion="2"]')).toBeFocused();

    // "/" goes to the filter, which narrows to tools that fit; Escape clears it first.
    await page.keyboard.press('/');
    const filter = launcher(page).getByRole('searchbox', { name: 'Filter tools for these files' });
    await expect(filter).toBeFocused();
    await expect(page.getByRole('dialog', { name: 'Search tools' })).toBeHidden();
    await page.keyboard.type('extract pdf pages');
    await expect(launcher(page).locator('[data-found] [data-row]').first()).toContainText(
      'Extract PDF Pages',
    );
    await page.keyboard.press('Escape');
    await expect(filter).toHaveValue('');
    await expect(launcher(page)).toBeVisible();

    // Escape again closes. The file is not discarded, and focus goes back to the button.
    await page.keyboard.press('Escape');
    await expect(launcher(page)).toBeHidden();
    await expect(opener).toBeFocused();
    await expect(tray(page)).toHaveAccessibleName('1 file ready. Open the file launcher.');

    // The chip reopens it; a digit opens that suggestion.
    await tray(page).press('Enter');
    await expect(launcher(page).locator('[data-suggestion="1"]')).toBeFocused();
    const second = await toolOf(launcher(page).locator('[data-suggestion="2"]'));
    await page.keyboard.press('2');
    await expect(page).toHaveURL(new RegExp(`/${second}/$`));
    await expect.poll(() => received(page, second)).toBe('1');
  });

  test('closing it gives focus back to the chip that opened it', async ({ page }) => {
    await openWith(page, [await pdf('chip.pdf')], '/about/');
    await page.keyboard.press('Escape');
    await tray(page).focus();
    await page.keyboard.press('Enter');
    await expect(launcher(page)).toBeVisible();
    // The chip is hidden while the launcher is open, and drawn again as it closes.
    await page.keyboard.press('Escape');
    await expect(launcher(page)).toBeHidden();
    await expect(tray(page)).toBeFocused();
  });

  test('Enter in the filter opens the first match', async ({ page }) => {
    await openWith(page, [await pdf()]);
    await launcher(page).getByRole('searchbox').fill('rotate pdf');
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/\/pdf\/rotate-pdf\/$/);
    await expect.poll(() => received(page, 'pdf/rotate-pdf')).toBe('1');
  });

  test('a filter that matches nothing offers the search over every tool', async ({ page }) => {
    await openWith(page, [await pdf()]);
    await launcher(page).getByRole('searchbox').fill('zzzz-nothing');
    await expect(launcher(page)).toContainText('No tool that fits matches “zzzz-nothing”.');
    await launcher(page).getByRole('button', { name: 'Search all tools' }).click();
    await expect(page.getByRole('dialog', { name: 'Search tools' })).toBeVisible();
    await page.keyboard.press('Escape');
    // The files were not lost on the way.
    await expect(tray(page)).toBeVisible();
  });

  test('removing a file can be undone, and Delete on a file removes it', async ({ page }) => {
    await openWith(page, [await pdf('keep.pdf'), await pdf('drop.pdf')]);
    await launcher(page).getByRole('button', { name: 'Remove drop.pdf' }).click();
    await expect(launcher(page).getByRole('heading', { level: 2 })).toHaveText(
      'What do you want to do with keep.pdf?',
    );
    await expect(launcher(page)).toContainText('Removed drop.pdf.');
    // Focus moved to the file that is left.
    await expect(launcher(page).getByRole('button', { name: 'Remove keep.pdf' })).toBeFocused();
    await launcher(page).getByRole('button', { name: 'Undo' }).click();
    await expect(launcher(page).getByRole('heading', { level: 2 })).toHaveText(
      'What do you want to do with these 2 PDF documents?',
    );

    await launcher(page).getByRole('button', { name: 'Remove keep.pdf' }).focus();
    await page.keyboard.press('Delete');
    await expect(launcher(page).getByRole('heading', { level: 2 })).toHaveText(
      'What do you want to do with drop.pdf?',
    );

    await launcher(page).getByRole('button', { name: 'Remove drop.pdf' }).click();
    await expect(launcher(page).getByRole('heading', { level: 2 })).toHaveText('Open a file');
    await expect(launcher(page)).toContainText('Drop files anywhere on the page');
    await expect(launcher(page).locator('input[data-add-more]')).toBeFocused();
  });

  test('more files given while it is open join the set', async ({ page }) => {
    await openWith(page, [await pdf('first.pdf')]);
    await dropOn(page, 'dialog h2', [await pdf('second.pdf')]);
    await expect(launcher(page).getByRole('heading', { level: 2 })).toHaveText(
      'What do you want to do with these 2 PDF documents?',
    );
    expect((await suggestions(page))[0]).toBe('Merge (Merge PDF)');
    await launcher(page)
      .locator('input[data-add-more]')
      .setInputFiles([png('third.png')]);
    await expect(launcher(page).getByRole('heading', { level: 2 })).toHaveText(
      'What do you want to do with these 3 files?',
    );
  });

  test('a mixed set can be split, and only the chosen part is handed over', async ({ page }) => {
    await openWith(page, [png('scan.png'), await pdf('form.pdf')]);
    const tabs = launcher(page).getByRole('tablist', { name: 'Which files' });
    await expect(tabs.getByRole('tab')).toHaveText([
      'All 2 files',
      '1 PDF document',
      '1 PNG image',
    ]);
    await expect(tabs.getByRole('tab', { name: 'All 2 files' })).toHaveAttribute(
      'aria-selected',
      'true',
    );

    await tabs.getByRole('tab', { name: '1 PNG image' }).click();
    expect(await suggestions(page)).toContain('Compress (Image Compressor & Converter)');
    await suggestionFor(page, 'image/image-compressor').click();

    await expect(page).toHaveURL(/\/image\/image-compressor\/$/);
    await expect.poll(() => received(page, 'image/image-compressor')).toBe('1');
    // The PDF was not sent along, and is still waiting.
    await expect(tray(page)).toHaveAccessibleName('1 file ready. Open the file launcher.');
    await tray(page).click();
    await expect(launcher(page).getByRole('heading', { level: 2 })).toHaveText(
      'What do you want to do with form.pdf?',
    );
  });

  test('says what is wrong with a file, and sets apart the tools that cannot work on it', async ({
    page,
  }) => {
    await openWith(page, [lockedPdf()]);
    await expect(launcher(page)).toContainText('Password-protected.');
    await expect(launcher(page).getByRole('heading', { name: 'Needs a step first' })).toBeVisible();
    // Said once for all of them, and folded while there are many.
    const blocked = launcher(page).locator('details[data-blocked="encrypted"]');
    await expect(blocked.locator('summary')).toContainText(
      /Cannot open a password-protected file\.\s*\d+ tools/,
    );
    await blocked.locator('summary').click();
    const openAnyway = (title: string) =>
      blocked.getByRole('link', { name: `Open anyway: ${title}`, exact: true });
    await expect(openAnyway('Merge PDF')).toHaveCount(0);
    await expect(openAnyway('Split PDF')).toHaveCount(1);
    // None of them is suggested, but each can still be opened by someone who knows the password.
    expect(await suggestions(page)).not.toContain('Split (Split PDF)');
    await openAnyway('Split PDF').click();
    await expect.poll(() => received(page, 'pdf/split-pdf')).toBe('1');
  });

  test('says when a name does not match the contents, and ranks for the contents', async ({
    page,
  }) => {
    await openWith(page, [{ ...png(), name: 'holiday.pdf', mimeType: PDF }]);
    await expect(launcher(page)).toContainText('Named .pdf, is a PNG image.');
    const offered = await suggestions(page);
    expect(offered[0]).toBe('Identify file type (File Type Detector)');
    expect(offered).toContain('Compress (Image Compressor & Converter)');
    expect(offered.join()).not.toContain('PDF');
    // The tool chosen for what the file is takes it, whatever its name says.
    await suggestionFor(page, 'image/image-compressor').click();
    await expect(page).toHaveURL(/\/image\/image-compressor\/$/);
    await expect.poll(() => received(page, 'image/image-compressor')).toBe('1');
    await expect(page.locator('section[data-tool]').getByText('holiday.pdf')).toBeVisible();
  });

  test('a file with no extension is taken for what it is', async ({ page }) => {
    // Saved from a chat or a camera with its extension lost; the browser gives it no type.
    await openWith(page, [{ ...png(), name: 'IMG_0001', mimeType: '' }]);
    await expect(launcher(page)).toContainText('PNG image');
    await suggestionFor(page, 'image/image-compressor').click();
    await expect(page).toHaveURL(/\/image\/image-compressor\/$/);
    await expect.poll(() => received(page, 'image/image-compressor')).toBe('1');
  });

  test('gives real options for a file nobody recognises, and none for an empty one', async ({
    page,
  }) => {
    await openWith(page, [
      { name: 'mystery.xyz', mimeType: '', buffer: Buffer.from([0, 255, 3, 0, 9, 200, 0, 17]) },
    ]);
    await expect(launcher(page)).toContainText('Unknown type · 8 B');
    await expect(launcher(page)).toContainText(
      'Not a type this site recognises. These work on any file.',
    );
    const offered = await suggestions(page);
    expect(offered[0]).toBe('Identify file type (File Type Detector)');
    expect(offered.length).toBe(3);

    await launcher(page).getByRole('button', { name: 'Remove mystery.xyz' }).click();
    await launcher(page)
      .locator('input[data-add-more]')
      .setInputFiles([{ name: 'nothing.txt', mimeType: 'text/plain', buffer: Buffer.alloc(0) }]);
    await expect(launcher(page)).toContainText('Empty file (0 bytes)');
    await expect(launcher(page)).toContainText('There is nothing in this file to work on.');
    await expect(launcher(page).locator('[data-suggestion]')).toHaveCount(0);
  });

  test('reads a folder where the browser can choose one, keeping paths and skipping clutter', async ({
    page,
  }, info) => {
    await openWith(page, [png('loose.png')]);
    const control = launcher(page).getByText('Choose a folder');
    if (!(await control.isVisible())) {
      // A phone has no folder to choose: the control is not offered there.
      await expect(control).toBeHidden();
      return;
    }
    const folder = info.outputPath('Trip');
    mkdirSync(path.join(folder, 'day-2'), { recursive: true });
    writeFileSync(path.join(folder, 'a.png'), makePng(8, 8));
    writeFileSync(path.join(folder, 'day-2', 'b.png'), makePng(8, 8));
    writeFileSync(path.join(folder, 'Thumbs.db'), 'junk');
    await launcher(page).locator('input[webkitdirectory]').setInputFiles(folder);
    await expect(launcher(page).getByRole('heading', { level: 2 })).toHaveText(
      'What do you want to do with these 3 PNG images?',
    );
    await expect(launcher(page)).toContainText('in Trip/day-2');
    await expect(launcher(page)).toContainText('Skipped 1 system file.');
    await expect(launcher(page)).not.toContainText('Thumbs.db');
  });

  test('has no accessibility violations, with warnings and blocked tools showing', async ({
    page,
  }) => {
    await openWith(page, [lockedPdf()]);
    await expect(launcher(page).getByRole('heading', { name: 'Needs a step first' })).toBeVisible();
    await launcher(page).locator('details[data-blocked] summary').click();
    await expect(
      launcher(page)
        .getByRole('link', { name: /^Open anyway: / })
        .first(),
    ).toBeVisible();
    await settled(page);
    await expectAccessible(page, 'launcher with a locked PDF');
    // Named by its question, described by what happens to the file.
    await expect(launcher(page)).toHaveAccessibleDescription(
      'Read in this tab only. Nothing is uploaded.',
    );
    await expect(launcher(page).getByRole('status')).toHaveText(
      /^Read locked\.pdf: PDF document, 4 pages, PDF 1\.7, \d+ B\. \d suggestions?, \d+ tools in total\. Password-protected\.$/,
    );

    await page.keyboard.press('Escape');
    await chooseFiles(page, [
      png('a.png'),
      png('b.png'),
      { ...png(), name: 'c.pdf', mimeType: PDF },
      textFile('d.csv', 'a,b\n1,2\n3,4\n'),
    ]);
    await expect(launcher(page).getByRole('tablist')).toBeVisible();
    await expect(launcher(page).locator('[data-suggestion]').first()).toBeVisible();
    await settled(page);
    await expectAccessible(page, 'launcher with a mixed set');
    await expectNoSidewaysScroll(page, 'launcher with a mixed set');

    await page.keyboard.press('Escape');
    await page.locator('h1').click();
    await pasteText(page, 'https://example.org/a?b=1');
    await expect(launcher(page).locator('[data-suggestion]').first()).toBeVisible();
    await settled(page);
    await expectAccessible(page, 'launcher with pasted text');
  });

  test('every row is big enough to hit, at any width', async ({ page }) => {
    // A locked file, so the rows of tools set apart are measured too.
    await openWith(page, [lockedPdf()]);
    await expect(launcher(page).locator('details[data-blocked]')).toHaveCount(1);
    // Every group unfolded, so every row there is gets measured.
    await launcher(page)
      .locator('details')
      .evaluateAll((groups) => {
        for (const group of groups) (group as HTMLDetailsElement).open = true;
      });
    // Measured at rest: while the panel is still arriving, every box is a hair off its size.
    await settled(page);
    const sizes = await launcher(page)
      .locator('a, button, summary, label')
      .evaluateAll((elements) =>
        elements
          .filter((element) => (element as HTMLElement).offsetParent !== null)
          .map((element) => {
            const box = element.getBoundingClientRect();
            return {
              what: element.textContent?.trim().slice(0, 30) || element.getAttribute('aria-label'),
              w: Math.round(box.width),
              h: Math.round(box.height),
            };
          }),
      );
    // WCAG 2.2 target size (minimum) is 24 px; rows people aim at are far larger.
    expect(sizes.filter((size) => size.w < 24 || size.h < 24)).toEqual([]);
    const rows = await launcher(page)
      .locator('[data-row]')
      .evaluateAll((links) => links.map((link) => link.getBoundingClientRect().height));
    expect(Math.min(...rows)).toBeGreaterThanOrEqual(44);
  });

  test('does not move when the person asks for less motion', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/');
    await dragOver(page, 'h1', [png()]);
    const seconds = (locator: ReturnType<typeof surface>) =>
      locator.evaluate((element) => {
        const style = getComputedStyle(element);
        return Math.max(parseFloat(style.animationDuration), parseFloat(style.transitionDuration));
      });
    expect(await seconds(surface(page))).toBeLessThan(0.001);
    await dropOn(page, 'h1', [png()]);
    await expect(launcher(page)).toBeVisible();
    expect(await seconds(launcher(page))).toBeLessThan(0.001);
  });

  test('on a phone, Back closes the sheet and keeps the page', async ({ page, isMobile }) => {
    await openWith(page, [await pdf()], '/about/');
    if (!isMobile) {
      // A desktop panel adds nothing to history.
      expect(await page.evaluate(() => history.length)).toBeLessThanOrEqual(2);
      return;
    }
    await page.goBack();
    await expect(launcher(page)).toBeHidden();
    await expect(page).toHaveURL(/\/about\/$/);
    await expect(tray(page)).toBeVisible();

    // A tool chosen takes the place of the entry the sheet added: Back from it is this page, once.
    await tray(page).click();
    await expect(launcher(page)).toBeVisible();
    const entries = await page.evaluate(() => history.length);
    await launcher(page).locator('[data-suggestion="1"]').click();
    await expect(page).not.toHaveURL(/\/about\/$/);
    await toolReady(page);
    expect(await page.evaluate(() => history.length)).toBe(entries);
    await page.goBack();
    await expect(page).toHaveURL(/\/about\/$/);
    await expect(launcher(page)).toBeHidden();
  });
});

test.describe('when the tool list cannot be had', () => {
  // The service worker would answer from its saved copy, which is the point of
  // saving it; here the worker is kept out so the failure itself can be seen.
  test.use({ serviceWorkers: 'block' });

  test('says so when the tool list cannot be loaded, keeps the files, and tries again', async ({
    page,
    watch,
  }) => {
    // Each engine words the aborted request its own way; Chromium also logs it, without the address.
    watch.allow(
      /^request failed: \S+\/file-index\.json |^console error: Failed to load resource/,
      'the test aborts the request for the tool list on purpose',
    );
    await page.goto('/');
    await page.route('**/file-index.json', (route) => route.abort());
    await chooseFiles(page, [await pdf('patient.pdf')]);
    await expect(launcher(page).getByRole('alert')).toHaveText(
      'The tool list could not load. Check your connection and try again. Your files are still here.',
    );
    await expect(launcher(page)).toContainText('patient.pdf');
    await page.unroute('**/file-index.json');
    await launcher(page).getByRole('button', { name: 'Try again' }).click();
    expect(await suggestions(page)).toHaveLength(3);
  });

  test('ignores a tool list from another version instead of ranking from it', async ({ page }) => {
    await page.goto('/');
    await page.route('**/file-index.json', (route) =>
      route.fulfill({
        json: {
          v: 99,
          tools: [
            ['pdf/evil', 'Evil', 'Do evil', 'edit', 100, ['*'], 1, 0, 0, [], [], [], [], [], 0, []],
          ],
        },
      }),
    );
    await chooseFiles(page, [await pdf()]);
    await expect(launcher(page).getByRole('alert')).toContainText('The tool list could not load.');
    await expect(launcher(page)).not.toContainText('Evil');
  });
});

test.describe('hand-off', () => {
  test('a tool opened in a new tab asks this one for the files', async ({ page, context }) => {
    await openWith(page, [await pdf('for-two-tabs.pdf', 3)]);
    const split = await findTool(page, 'Split PDF');
    const [opened] = await Promise.all([
      context.waitForEvent('page'),
      split.getByRole('link', { name: 'Open Split PDF in a new tab' }).click(),
    ]);
    await opened.waitForLoadState();
    await expect.poll(() => received(opened, 'pdf/split-pdf'), { timeout: 30_000 }).toBe('1');
    await expect(opened.locator('section[data-tool]').getByText('for-two-tabs.pdf')).toBeVisible();
    expect(new URL(opened.url()).hash).toBe('');
    // The first tab still has the file and can send it elsewhere too.
    await expect(launcher(page)).toContainText('for-two-tabs.pdf');
    await (await findTool(page, 'Rotate PDF')).locator('[data-row]').click();
    await expect.poll(() => received(page, 'pdf/rotate-pdf')).toBe('1');
    await opened.close();
  });

  test('a link whose files are gone says so, and offers to choose them again', async ({ page }) => {
    const watch = watchPage(page);
    // The page that held the files was closed, or this one was loaded afresh.
    await page.goto('/pdf/merge-pdf/#h=0123456789abcdef0123456789abcdef');
    const notice = page.locator('[data-file-notice]');
    await expect(notice).toContainText('The files you chose did not come through', {
      timeout: 15_000,
    });
    await expect(notice).toContainText('files are never stored');
    expect(new URL(page.url()).hash).toBe('');
    await expectAccessible(page, 'tool page with the hand-off notice');

    await notice
      .locator('input[type="file"]')
      .setInputFiles([await pdf('again-1.pdf'), await pdf('again-2.pdf')]);
    const tool = page.locator('section[data-tool]');
    await expect(tool.getByText('again-1.pdf')).toBeVisible();
    await expect(tool.getByText('again-2.pdf')).toBeVisible();
    await expect(notice).toBeEmpty();
    watch.assertClean('a hand-off link with nothing behind it');
  });

  test('a fragment that is not a hand-off token is left alone', async ({ page }) => {
    await page.goto('/pdf/merge-pdf/#h=not-a-token');
    await toolReady(page);
    expect(new URL(page.url()).hash).toBe('#h=not-a-token');
    await expect(page.locator('[data-file-notice]')).toBeEmpty();
  });

  test('reaches tools built in every way: a shell, a custom layout, a text field', async ({
    page,
    watch,
    browserName,
  }) => {
    // Each case leaves a tool page as soon as its file shows, sometimes while a
    // worker or prefetch of that page is still fetching its scripts. Firefox
    // reports the cut-off fetch as NS_BINDING_ABORTED and WebKit on Linux
    // reports it as `Load failed` on the page it left.
    watch.allow(
      /^uncaught: "NS_BINDING_ABORTED: " \{file: "\S+\/_next\/static\/chunks\/turbopack-worker-/,
      'a worker cut off by leaving its page is not a fault of the page',
    );
    if (browserName === 'webkit') {
      watch.allow(
        /^uncaught: Load failed$/,
        'WebKit reports a module worker or fetch cut off by leaving a tool page as Load failed',
      );
    }
    const cases: [tool: string, files: TestFile[], shows: string | RegExp][] = [
      // FileConverterShell
      ['image/image-compressor', [png('shell.png')], 'shell.png'],
      // InspectorShell with a file source
      ['security/hash-generator', [png('inspect.png')], 'inspect.png'],
      // A custom layout built on Dropzone
      ['files/hex-viewer', [png('custom.png')], '89 50 4e 47'],
      // TextTransformShell: the file's text lands in the input
      ['data/csv-json-converter', [textFile('table.csv', 'name,age\nAda,36\n')], /Ada/],
      // InspectorShell with only a text area, for a tool that declares text files
      [
        'social/social-character-counter',
        [textFile('post.txt', 'Counted from a file')],
        /Counted from a file/,
      ],
    ];
    for (const [tool, files, shows] of cases) {
      await openWith(page, files);
      const title = await page.evaluate(async (id) => {
        const index = (await (await fetch('/file-index.json')).json()) as {
          tools: [string, string][];
        };
        return index.tools.find((row) => row[0] === id)?.[1] ?? '';
      }, tool);
      await launcher(page).getByRole('searchbox').fill(title);
      await launcher(page).locator('[data-found] [data-row]').first().click();
      await expect(page).toHaveURL(new RegExp(`/${tool}/$`));
      await expect
        .poll(() => received(page, tool), { message: `${tool} received the file` })
        .toBe('1');
      const section = page.locator('section[data-tool]');
      const shown =
        typeof shows === 'string'
          ? section.getByText(shows).first()
          : section.locator('textarea').first();
      if (typeof shows === 'string') await expect(shown).toBeVisible({ timeout: 20_000 });
      else await expect(shown).toHaveValue(shows);
    }
  });
});

/**
 * Starts a drag and waits for what it sets loading: the launcher's code and the
 * list of tools. A real drag lasts long enough for that; a test's drop follows
 * its drag at once, and would be timing the download instead of the site.
 */
async function warmed(page: Page): Promise<void> {
  await appReady(page);
  const index = page.waitForResponse((response) => response.url().endsWith('/file-index.json'));
  await dragOver(page, 'h1', [png()]);
  await index;
  await page.waitForLoadState('networkidle');
  await expect(surface(page)).toBeHidden();
}

test.describe('many files', () => {
  // These two time the site. Other suites share this machine, and a processor
  // that is busy elsewhere makes any page late; a second and third look tell
  // a slow site, which is slow every time, from a slow moment.
  test.describe.configure({ retries: 2 });

  test('one file is answered at once', async ({ page }) => {
    await page.goto('/');
    await warmed(page);
    const transfer = await transferOf(page, [png('quick.png', 800, 600)]);
    const timing = page.evaluate(
      () =>
        new Promise<number>((resolve) => {
          let zero = 0;
          document.addEventListener('drop', () => (zero = performance.now()), {
            capture: true,
            once: true,
          });
          const observer = new MutationObserver(() => {
            if (!document.querySelector('[data-suggestion]')) return;
            observer.disconnect();
            resolve(performance.now() - zero);
          });
          observer.observe(document.body, { childList: true, subtree: true });
        }),
    );
    await dropTransfer(page, 'h1', transfer);
    const elapsed = await timing;
    test.info().annotations.push({ type: 'measured', description: `${Math.round(elapsed)} ms` });
    // The aim is 100 ms on a mid-range phone; allow extra headroom on 2-core CI runners
    // running software-rendered WebKit/Firefox in parallel.
    const answerLimit = process.env.CI ? 800 : 400;
    expect(elapsed, 'ms from the drop to the suggestions').toBeLessThan(answerLimit);
  });

  test('five hundred files are read without freezing the page', async ({ page }) => {
    const files: TestFile[] = Array.from({ length: 500 }, (_, index) =>
      index % 3 === 0
        ? textFile(`notes-${index}.txt`, `Note number ${index}\nwith two lines`)
        : {
            name: `shot-${index}.png`,
            mimeType: 'image/png',
            buffer: makePng(4 + (index % 7), 4),
          },
    );
    const measure = async () => {
      await page.goto('/');
      await warmed(page);
      // How unevenly frames arrive on this machine right now, with the page doing nothing.
      const idle = await page.evaluate(
        () =>
          new Promise<number>((resolve) => {
            let last = performance.now();
            let worst = 0;
            const until = last + 400;
            const tick = (now: number) => {
              worst = Math.max(worst, now - last);
              last = now;
              if (now < until) requestAnimationFrame(tick);
              else resolve(worst);
            };
            requestAnimationFrame(tick);
          }),
      );
      // Built first: making five hundred files inside the page is the test's work, not the site's.
      const transfer = await transferOf(page, files);
      // Timed inside the page, from the moment it is handed the drop until every
      // file has been read, with nothing from the test running in between: a
      // test's own polling of the page shows up as dropped frames otherwise.
      const timing = page.evaluate(
        () =>
          new Promise<{ suggestion: number; read: number; worstGap: number }>((resolve) => {
            let zero = 0;
            let last = 0;
            let worstGap = 0;
            let suggestion = 0;
            let done = false;
            const tick = (now: number) => {
              if (zero) worstGap = Math.max(worstGap, now - last);
              last = now;
              if (!done) requestAnimationFrame(tick);
            };
            requestAnimationFrame(tick);
            document.addEventListener(
              'drop',
              () => {
                zero = performance.now();
                last = zero;
              },
              { capture: true, once: true },
            );
            const observer = new MutationObserver(() => {
              const now = performance.now() - zero;
              if (!suggestion && document.querySelector('[data-suggestion]')) suggestion = now;
              if (
                document.querySelector('[data-launcher]')?.textContent?.includes('333 × PNG image')
              ) {
                observer.disconnect();
                // A few more frames, to catch a stall right after the last file.
                setTimeout(() => {
                  done = true;
                  resolve({ suggestion, read: now, worstGap });
                }, 300);
              }
            });
            observer.observe(document.body, {
              childList: true,
              subtree: true,
              characterData: true,
            });
          }),
      );
      await dropTransfer(page, 'h1', transfer);
      return { ...(await timing), idle };
    };
    // This machine runs other suites at the same time, and a busy processor
    // drops frames of its own. A freeze caused by the site happens every time
    // and comes on top of whatever the machine is doing; one caused by the
    // neighbours does neither. So: the stall beyond the idle page's own, and
    // the best of three (with extra headroom for 2-core CI software rendering).
    const stallLimit = process.env.CI ? 500 : 200;
    const stall = (run: { worstGap: number; idle: number }) => run.worstGap - run.idle;
    let measured = await measure();
    for (let again = 0; again < 2 && stall(measured) >= stallLimit; again += 1) {
      const next = await measure();
      if (stall(next) < stall(measured)) measured = next;
    }
    test.info().annotations.push({ type: 'measured', description: JSON.stringify(measured) });
    expect(measured.suggestion, 'ms from the drop to the first suggestions').toBeLessThan(2000);
    expect(
      stall(measured),
      'longest gap between frames while reading, beyond an idle page’s, in ms',
    ).toBeLessThan(stallLimit);

    await expect(launcher(page).getByRole('heading', { level: 2 })).toHaveText(
      'What do you want to do with these 500 files?',
    );
    // Folded into a summary by kind; the full list is one click away.
    await expect(launcher(page)).toContainText('333 × PNG image · 167 × Plain text');
    await expect(launcher(page).getByRole('button', { name: 'Show all 500' })).toBeVisible();
    await expect(launcher(page).locator('[data-file]')).toHaveCount(0);
    expect((await suggestions(page))[0]).toBe('Add to a ZIP (Zip File Maker)');

    await launcher(page).getByRole('button', { name: 'Show all 500' }).click();
    await expect(launcher(page).locator('[data-file]')).toHaveCount(500);
    await expectNoSidewaysScroll(page, 'launcher with 500 files listed');
  });

  test('a set stops at two thousand files and says so', async ({ page }) => {
    await page.goto('/');
    await appReady(page);
    await page.evaluate(() => {
      const dataTransfer = new DataTransfer();
      for (let index = 0; index < 2100; index += 1)
        dataTransfer.items.add(new File(['x'], `f${index}.txt`));
      const target = document.querySelector('h1');
      target?.dispatchEvent(
        new DragEvent('dragover', { dataTransfer, bubbles: true, cancelable: true }),
      );
      target?.dispatchEvent(
        new DragEvent('drop', { dataTransfer, bubbles: true, cancelable: true }),
      );
    });
    await expect(launcher(page).getByRole('heading', { level: 2 })).toHaveText(/these 2,000 /);
    await expect(launcher(page)).toContainText(
      'Took the first 2,000 files. The rest were left out.',
    );
  });
});

test.describe('privacy', () => {
  test('nothing about a file leaves the device or is stored on it', async ({ page }) => {
    const MARKER = 'f1le-c0ntent-marker-7c9e2b41d05a4f6e';
    const NAME = 'tax-return-2026-private';
    const secret = textFile(
      `${NAME}.csv`,
      `account,balance\n${MARKER},1200\nsavings,90000\n`,
      'text/csv',
    );
    const origin = new URL(
      page.url() === 'about:blank' ? (test.info().project.use.baseURL ?? '') : page.url(),
    ).origin;
    const requests: { url: string; method: string; body: string | null }[] = [];
    page.on('request', (request) =>
      requests.push({ url: request.url(), method: request.method(), body: request.postData() }),
    );

    // A full journey: drop, look, filter, hand over, land, and paste text as well.
    await page.goto('/');
    await dropOn(page, 'h1', [secret]);
    await expect(launcher(page).locator('[data-suggestion]').first()).toBeVisible();
    await launcher(page).getByRole('searchbox').fill('json');
    await launcher(page).locator('[data-found] [data-row]').first().click();
    await expect(page.locator('section[data-tool][data-handoff-received="1"]')).toBeVisible();
    await page.locator('h1').click();
    await pasteText(page, `${MARKER} pasted`);
    await page.goto('/about/');
    await pasteText(page, `${MARKER} pasted again`);
    await expect(launcher(page)).toBeVisible();
    await page.keyboard.press('Escape');

    // Every request went to the site itself, was a plain GET, and named nothing of the file.
    expect(requests.length).toBeGreaterThan(5);
    for (const request of requests) {
      if (/^(blob|data):/.test(request.url)) continue;
      expect(new URL(request.url).origin, request.url).toBe(origin);
      // The site's own offline check asks for a page's headers; that carries nothing either.
      expect(['GET', 'HEAD'], request.url).toContain(request.method);
      expect(request.body, request.url).toBeNull();
      expect(request.url, 'a request names the file').not.toContain(NAME);
      expect(request.url, 'a request carries file content').not.toContain(MARKER);
      expect(new URL(request.url).hash, 'a request carries a hand-off token').toBe('');
    }

    // Nothing was written anywhere a later visit, or anyone else, could read.
    const stored = await page.evaluate(async () => {
      const dump: string[] = [];
      for (const store of [localStorage, sessionStorage]) {
        for (let index = 0; index < store.length; index += 1) {
          const key = store.key(index) ?? '';
          dump.push(key, store.getItem(key) ?? '');
        }
      }
      dump.push(document.cookie, JSON.stringify(history.state), location.href);
      const databases = 'databases' in indexedDB ? await indexedDB.databases() : [];
      dump.push(...databases.map((database) => database.name ?? ''));
      for (const name of await caches.keys()) {
        const cache = await caches.open(name);
        for (const request of await cache.keys()) {
          dump.push(request.url);
          const response = await cache.match(request);
          const type = response?.headers.get('content-type') ?? '';
          if (response && /json|text|html/.test(type)) dump.push(await response.text());
        }
      }
      return dump.join('\n');
    });
    expect(stored).not.toContain(MARKER);
    expect(stored).not.toContain(NAME);
    expect(stored).not.toMatch(/#h=[0-9a-f]{32}/);
    // The launcher added no storage of its own: only what the site kept before it existed.
    const keys = await page.evaluate(() => [
      Object.keys(localStorage).sort(),
      Object.keys(sessionStorage).sort(),
    ]);
    expect(keys[0]?.filter((key) => /file|hand|launch|tray/i.test(key))).toEqual([]);
    expect(keys[1]).toEqual([]);
  });

  test('the address never keeps the hand-off token, and Back does not bring it back', async ({
    page,
  }) => {
    await openWith(page, [await pdf()]);
    const first = launcher(page).locator('[data-suggestion="1"]');
    const href = await first.getAttribute('href');
    const tool = await toolOf(first);
    expect(href).toBe(`/${tool}/#h=${href?.split('#h=')[1]}`);
    expect(href).toMatch(/#h=[0-9a-f]{32}$/);
    await first.click();
    await expect.poll(() => received(page, tool)).toBe('1');
    expect(page.url()).not.toContain('#');
    await page.goBack();
    await page.goForward();
    await toolReady(page);
    expect(page.url()).not.toContain('#h=');
    // The token named an offer that is over: following it again brings nothing.
    await page.goto(`${href}`);
    await expect(page.locator('[data-file-notice]')).toContainText('did not come through', {
      timeout: 15_000,
    });
  });
});
