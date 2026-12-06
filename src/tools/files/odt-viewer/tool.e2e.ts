import { expect, openTool, test, watchPage } from '@e2e/support';

test('opens the sample document and renders its structure', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'files/odt-viewer');
  await page.getByRole('button', { name: 'Open a sample document' }).click();
  await expect(page.getByText('Opened sample.odt:', { exact: false })).toBeVisible();
  await expect(
    page.getByRole('heading', { name: 'Harbour cleanup: volunteer briefing', level: 1 }),
  ).toBeVisible();
  await expect(page.getByRole('cell', { name: 'Shoreline sweep in teams of four' })).toBeVisible();
  await expect(page.getByText('green flags', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Save as text' })).toBeVisible();
  watch.assertClean();
});

test('explains a file that is not an .odt', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'files/odt-viewer');
  await page.locator('input[type="file"]').setInputFiles({
    name: 'letter.odt',
    mimeType: 'application/vnd.oasis.opendocument.text',
    buffer: Buffer.from('plain text, not a package'),
  });
  await expect(page.getByText('This is not an OpenDocument file.', { exact: false })).toBeVisible();
  watch.assertClean();
});
