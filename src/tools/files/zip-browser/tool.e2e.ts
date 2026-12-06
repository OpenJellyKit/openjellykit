import { expect, makeZip, openTool, savedFile, test, watchPage } from '@e2e/support';

test('lists an archive as a tree and previews one file', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'files/zip-browser');
  await page.locator('input[type="file"]').setInputFiles({
    name: 'project.zip',
    mimeType: 'application/zip',
    buffer: makeZip({
      'docs/readme.txt': 'Read me first.\n'.repeat(20),
      'docs/notes/plan.md': '# Plan\n',
      'top.txt': 'top level',
    }),
  });
  await expect(page.getByText('3 files in 2 folders.')).toBeVisible();
  await expect(page.getByRole('rowheader', { name: /plan\.md/ })).toBeVisible();

  await page.getByRole('button', { name: 'Preview docs/readme.txt' }).click();
  await expect(page.locator('pre').filter({ hasText: 'Read me first.' })).toBeVisible();
  const saved = await savedFile(page, () =>
    page.getByRole('button', { name: 'Download this file' }).click(),
  );
  expect(saved.bytes.toString()).toBe('Read me first.\n'.repeat(20));

  await page.getByRole('textbox', { name: 'Filter by path' }).fill('plan');
  await expect(page.getByRole('rowheader', { name: /top\.txt/ })).toHaveCount(0);
  watch.assertClean();
});

test('opens the sample and shows its picture', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'files/zip-browser');
  await page.getByRole('button', { name: 'Load a sample archive' }).click();
  await page.getByRole('button', { name: 'Preview field-notes/photos/meadow.png' }).click();
  await expect(page.getByRole('img', { name: /meadow\.png/ })).toBeVisible();
  watch.assertClean();
});

test('refuses a file that is not a ZIP, in words', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'files/zip-browser');
  await page.locator('input[type="file"]').setInputFiles({
    name: 'fake.zip',
    mimeType: 'application/zip',
    buffer: Buffer.from('This is plain text wearing a .zip name.'),
  });
  await expect(page.getByText('This file is not a ZIP archive.')).toBeVisible();
  watch.assertClean();
});
