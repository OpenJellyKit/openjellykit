import { Document, ExternalHyperlink, HeadingLevel, Packer, Paragraph, TextRun } from 'docx';
import { expect, openTool, test, watchPage } from '@e2e/support';
import { DISGUISED_TARGETS, hostileDocx, outsideDocx, restyleDocx } from './fixtures';

type Page = Parameters<typeof openTool>[0];

const DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

async function minutes(): Promise<Buffer> {
  const doc = new Document({
    sections: [
      {
        children: [
          new Paragraph({ text: 'Board minutes', heading: HeadingLevel.HEADING_1 }),
          new Paragraph({
            children: [
              new TextRun('Agreed: '),
              new TextRun({ text: 'ship it', bold: true }),
              new TextRun(' — שלום, 東京 🎉'),
            ],
          }),
          new Paragraph({
            children: [
              new ExternalHyperlink({
                link: 'https://example.org/agenda',
                children: [new TextRun('the agenda')],
              }),
            ],
          }),
        ],
      },
    ],
  });
  return Packer.toBuffer(doc);
}

/** From the moment the tool is open: every request to an origin other than the site's. */
function offSite(page: Page): string[] {
  const site = new URL(page.url()).origin;
  const seen: string[] = [];
  page.on('request', (request) => {
    const url = request.url();
    if (/^(?:data|blob):/.test(url)) return;
    if (new URL(url).origin !== site) seen.push(url);
  });
  return seen;
}

/**
 * Firefox's console line when the page's policy refuses an eval in one of the site's own chunks.
 */
const REFUSED_EVAL =
  /Content-Security-Policy: The page.s settings blocked a JavaScript eval \(script-src\).*\{file: "[^"]*\/_next\/static\/chunks\/[^"]+\.js" line: \d+\}/;

/**
 * docx-preview reads the file with JSZip, whose stream support brings in the
 * bundler's Node `util` polyfill; when it first loads (on the first file
 * opened), the polyfill's generator check calls Function("return function*()
 * {}") inside a try. The site's policy refuses it, as it should, the check
 * catches the refusal, and the policy has no address to report to. Firefox
 * alone logs the refusal. Every such line is allowed only after the test has
 * fetched the chunk it names and found that very probe at the line and column
 * reported, so an eval anywhere else still fails the test.
 */
function allowPolyfillProbe(page: Page): () => Promise<void> {
  const refusals: { url: string; lineNumber: number; columnNumber: number }[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error' && REFUSED_EVAL.test(message.text())) {
      refusals.push(message.location());
    }
  });
  watchPage(page).allow(
    REFUSED_EVAL,
    'the generator probe in the util polyfill JSZip loads, refused by the policy and caught',
  );
  return async () => {
    for (const { url, lineNumber, columnNumber } of refusals) {
      const source = await (await page.request.get(url)).text();
      const line = source.split('\n')[lineNumber - 1] ?? '';
      expect(line.slice(Math.max(0, columnNumber - 80), columnNumber + 80), url).toContain(
        'Function("return function*() {}")',
      );
    }
  };
}

async function choose(page: Page, name: string, buffer: Buffer, mimeType = DOCX) {
  await page.locator('input[type="file"]').setInputFiles({ name, mimeType, buffer });
}

test('shows a Word document as pages and prints only the pages', async ({ page }) => {
  const probe = allowPolyfillProbe(page);
  await openTool(page, 'files/docx-viewer');
  const requests = offSite(page);
  await choose(page, 'minutes.docx', await minutes());
  await expect(page.getByText('minutes.docx: 1 page shown.')).toBeVisible({ timeout: 30_000 });
  const view = page.getByRole('region', { name: 'Pages of minutes.docx' });
  await expect(view.getByText('Board minutes')).toBeVisible();
  await expect(view.getByText('— שלום, 東京 🎉')).toBeVisible();
  const link = view.getByRole('link', { name: 'the agenda' });
  await expect(link).toHaveAttribute('href', 'https://example.org/agenda');
  await expect(link).toHaveAttribute('target', '_blank');
  await expect(page.getByText(/Pages are an approximation/)).toBeVisible();

  await page.emulateMedia({ media: 'print' });
  await expect(view.getByText('Board minutes')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Print' })).toBeHidden();
  await expect(page.locator('header').first()).toBeHidden();
  await page.emulateMedia({ media: 'screen' });

  await page.evaluate(() => {
    window.print = () => {
      document.body.dataset.printed = 'yes';
    };
  });
  await page.getByRole('button', { name: 'Print' }).click();
  await expect(page.locator('body')).toHaveAttribute('data-printed', 'yes');
  expect(requests).toEqual([]);
  await probe();
});

test('neutralises links and loads nothing the document points to', async ({ page }) => {
  const probe = allowPolyfillProbe(page);
  await openTool(page, 'files/docx-viewer');
  const requests = offSite(page);
  await choose(
    page,
    'hostile.docx',
    Buffer.from(
      hostileDocx({
        title: 'Quarterly report',
        before: 'Plain text before the links.',
        web: 'Visit the project page',
        script: 'Click for a surprise',
        file: 'Open the share',
        end: 'The end.',
        scriptTarget: 'javascript:document.body.dataset.ran="yes"',
      }),
    ),
  );
  await expect(page.getByText('hostile.docx: 1 page shown.')).toBeVisible({ timeout: 30_000 });
  const view = page.getByRole('region', { name: 'Pages of hostile.docx' });
  await expect(view.getByText('The end.')).toBeVisible();
  await expect(view.getByRole('link', { name: 'Visit the project page' })).toHaveAttribute(
    'rel',
    'noopener noreferrer',
  );
  const script = view.getByText('Click for a surprise');
  await expect(script).not.toHaveAttribute('href', /./);
  await script.click();
  await expect(page.getByText(/2 links that were not web or email addresses/)).toBeVisible();
  await expect(page.getByText(/2 items the document links to outside the file/)).toBeVisible();
  expect(await page.evaluate(() => document.body.dataset.ran)).toBeUndefined();
  expect(await view.locator('iframe').count()).toBe(0);
  expect(requests).toEqual([]);
  await probe();
});

test('loads and runs nothing from the places a document can point outside itself', async ({
  page,
}) => {
  const probe = allowPolyfillProbe(page);
  await openTool(page, 'files/docx-viewer');
  const requests = offSite(page);
  const links = DISGUISED_TARGETS.map((_, index) => `Disguised link ${index + 1}`);
  await choose(
    page,
    'outside.docx',
    Buffer.from(outsideDocx({ field: 'A field', cached: 'Cached result', links, end: 'The end.' })),
  );
  await expect(page.getByText('outside.docx: 1 page shown.')).toBeVisible({ timeout: 30_000 });
  const view = page.getByRole('region', { name: 'Pages of outside.docx' });
  await expect(view.getByText('The end.')).toBeVisible();
  for (const words of links) {
    const link = view.getByText(words);
    await expect(link).not.toHaveAttribute('href', /./);
    await link.click();
  }
  // Give a picture, a frame or a script the document carried the time to try.
  await page.waitForTimeout(500);
  expect(await page.evaluate(() => document.body.dataset.ran)).toBeUndefined();
  expect(page.url()).toContain('/files/docx-viewer');
  expect(requests).toEqual([]);
  await probe();
});

test('keeps everything the document styles inside its own pages', async ({ page }) => {
  const probe = allowPolyfillProbe(page);
  await openTool(page, 'files/docx-viewer');
  const requests = offSite(page);
  await choose(
    page,
    'restyle.docx',
    Buffer.from(
      restyleDocx({
        styled: 'Styled paragraph',
        jump: 'Jump to the bookmark',
        pageFont: 'GeistSans',
      }),
    ),
  );
  // Its styles try to hide the whole site, and a shape is fixed over the whole window.
  await expect(page.getByText('restyle.docx: 1 page shown.')).toBeVisible({ timeout: 30_000 });
  await expect(page.locator('header').first()).toBeVisible();
  await page.getByRole('button', { name: 'Print' }).click({ trial: true });
  await page.getByRole('button', { name: 'Close document' }).click({ trial: true });
  await page.locator('header').first().getByRole('link').first().click({ trial: true });
  expect(await page.evaluate(() => getComputedStyle(document.body).visibility)).toBe('visible');
  expect(requests).toEqual([]);
  await probe();
});

test('refuses an old .doc file in words', async ({ page }) => {
  await openTool(page, 'files/docx-viewer');
  const ole = Buffer.alloc(1024);
  Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]).copy(ole);
  await choose(page, 'letter.doc', ole, 'application/msword');
  await expect(
    page.getByText(/letter\.doc is an older Word 97-2003 document \(\.doc\)/),
  ).toBeVisible();
  await choose(page, 'fake.docx', Buffer.from('not a zip'));
  await expect(page.getByText('fake.docx is not a Word document (.docx).')).toBeVisible();
});
