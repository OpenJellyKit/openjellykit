import type { Page } from '@playwright/test';
import { PDFDocument } from 'pdf-lib';
import { expect, makePdf, openTool, test, watchPage } from '@e2e/support';

/** Whether this browser reports a touch screen with no hover, as phones and tablets do. */
const touchOnly = (page: Page) =>
  page.evaluate(() => matchMedia('(hover: none) and (pointer: coarse)').matches);

test('the file picker speaks to the device: a big button on a phone, drop words with a mouse', async ({
  page,
}) => {
  await openTool(page, 'pdf/merge-pdf');
  const zone = page
    .getByRole('main')
    .locator('label')
    .filter({ has: page.locator('input[type="file"]') });
  const touch = await touchOnly(page);
  // Phone projects emulate a touch screen; desktop ones a mouse.
  expect(touch).toBe(Boolean(test.info().project.use.isMobile));

  // Both say how many files the tool takes, from its meta.ts.
  await expect(zone.getByText('Up to 500 files')).toBeVisible();
  if (touch) {
    await expect(zone.getByText(/Drop/)).toBeHidden();
    const button = zone.getByText('Choose PDFs', { exact: true });
    await expect(button).toBeVisible();
    const box = await button.boundingBox();
    expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
    await expect(zone.getByText('From your files', { exact: true })).toBeVisible();
    // The words a screen reader gives the picker are the ones on screen.
    await expect(page.locator('input[type="file"]')).toHaveAccessibleName(
      /^Choose PDFs\s*From your files\s*Up to 500 files$/,
    );
  } else {
    await expect(zone.getByText('Drop PDFs here', { exact: true })).toBeVisible();
    await expect(zone.getByText('Choose PDFs', { exact: true })).toBeHidden();
  }
});

test('a photo given to Merge PDF gets a notice that stays and leads to Images to PDF', async ({
  page,
}) => {
  const watch = watchPage(page);
  await openTool(page, 'pdf/merge-pdf');
  await page.locator('input[type="file"]').setInputFiles({
    name: 'holiday.jpg',
    mimeType: 'image/jpeg',
    buffer: Buffer.from([0xff, 0xd8, 0xff, 0xe0]),
  });
  const notice = page.getByRole('main').getByRole('alert');
  await expect(notice).toContainText('holiday.jpg was not added');
  await expect(notice).toContainText('Merge PDF cannot take holiday.jpg (JPEG image).');
  const way = notice.getByRole('link', { name: /Images to PDF/ });
  await expect(way).toHaveAttribute('href', '/pdf/images-to-pdf/');

  // Still there long after a toast would have gone.
  await page.waitForTimeout(10_000);
  await expect(notice).toBeVisible();
  await expect(way).toBeVisible();

  // Dismiss with the keyboard: the notice goes and focus returns to the picker.
  await notice.getByRole('button', { name: 'Dismiss' }).focus();
  await page.keyboard.press('Enter');
  await expect(notice).toHaveCount(0);
  await expect(page.locator('input[type="file"]')).toBeFocused();

  // In a mixed set the PDF is added and only the photo is refused.
  await page.locator('input[type="file"]').setInputFiles([
    { name: 'scan.heic', mimeType: 'image/heic', buffer: Buffer.from('x') },
    { name: 'report.pdf', mimeType: 'application/pdf', buffer: await makePdf(1) },
  ]);
  await expect(notice).toContainText('scan.heic was not added');
  await expect(page.getByText('1 page', { exact: true })).toBeVisible();

  // The way out works, from the keyboard.
  await notice.getByRole('link', { name: /Images to PDF/ }).focus();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/pdf\/images-to-pdf\/$/);
  watch.assertClean();
});

test.describe('a refused file when the site cannot be reached', () => {
  // Requests a service worker answers cannot be intercepted, so it is kept out of these.
  test.use({ serviceWorkers: 'block' });
  const photo = { name: 'holiday.jpg', mimeType: 'image/jpeg', buffer: Buffer.from([0xff, 0xd8]) };

  test('without the list of tools, the notice still offers a way out', async ({ page, watch }) => {
    // Each engine words the aborted request its own way; Chromium also logs it, without the address.
    watch.allow(
      /^request failed: \S+\/file-routes\.json |^console error: Failed to load resource/,
      'the test aborts the request for the list of tools on purpose',
    );
    await openTool(page, 'pdf/merge-pdf');
    await page.route('**/file-routes.json', (route) => route.abort());
    await page.locator('input[type="file"]').setInputFiles(photo);
    const notice = page.getByRole('main').getByRole('alert');
    await expect(notice).toContainText('holiday.jpg was not added');
    await expect(notice.getByRole('link', { name: 'Find a tool for it' })).toHaveAttribute(
      'href',
      '/',
    );
  });

  test('without the code that explains it, the file is still not dropped in silence', async ({
    page,
    watch,
  }) => {
    watch.allow(
      /^request failed: \S+\/(_next\/static\/\S+|file-routes\.json) |^console error: Failed to load resource/,
      'the test aborts the code chunks and the list of tools on purpose',
    );
    await openTool(page, 'pdf/merge-pdf');
    // A tab left open across a release: the chunks it would load next are gone.
    await page.route('**/_next/static/**', (route) => route.abort());
    await page.route('**/file-routes.json', (route) => route.abort());
    await page.locator('input[type="file"]').setInputFiles(photo);
    const notice = page.getByRole('main').getByRole('alert');
    await expect(notice).toContainText('holiday.jpg was not added');
    await expect(notice.getByRole('link', { name: 'Find a tool for it' })).toBeVisible();
  });
});

/** A PDF that declares itself encrypted, which is all it takes for this tool to refuse it. */
async function makeEncryptedPdf(): Promise<Buffer> {
  const pdf = await PDFDocument.create();
  pdf.addPage([100, 100]);
  pdf.context.trailerInfo.Encrypt = pdf.context.register(
    pdf.context.obj({ Filter: 'Standard', V: 4, R: 4 }),
  );
  return Buffer.from(await pdf.save());
}

test('a locked PDF is marked when it is added, and Merge says it needs two it can read', async ({
  page,
}) => {
  await openTool(page, 'pdf/merge-pdf');
  await page.locator('input[type="file"]').setInputFiles([
    { name: 'good.pdf', mimeType: 'application/pdf', buffer: await makePdf(2, 100) },
    { name: 'locked.pdf', mimeType: 'application/pdf', buffer: await makeEncryptedPdf() },
  ]);
  const rows = page.getByRole('main').getByRole('listitem');
  // Before anyone presses Merge.
  await expect(rows.filter({ hasText: 'locked.pdf' })).toContainText(/It will be left out\./, {
    timeout: 30_000,
  });
  await expect(rows.filter({ hasText: 'good.pdf' })).toContainText('2 pages');

  await page.getByRole('button', { name: 'Merge PDFs' }).click();
  const alert = page.getByRole('main').getByRole('alert');
  await expect(alert).toContainText('Merging needs at least 2 PDFs that can be read.');
  await expect(alert).toContainText('1 encrypted file is left out.');
  // One message, not two.
  await expect(alert).toHaveCount(1);

  // With a second readable file, the merge goes ahead without the locked one.
  await page.locator('input[type="file"]').setInputFiles({
    name: 'more.pdf',
    mimeType: 'application/pdf',
    buffer: await makePdf(1, 300),
  });
  await page.getByRole('button', { name: 'Merge PDFs' }).click();
  const result = page.getByRole('region', { name: 'Result' });
  await expect(result).toContainText('good-merged.pdf');
  // The headline counts what is in the PDF: two files and their three pages, not the locked one.
  await expect(result.getByRole('heading')).toHaveText('Merged 2 files into one PDF · 3 pages');
});
