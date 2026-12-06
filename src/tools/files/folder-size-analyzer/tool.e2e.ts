import { expect, openTool, test, watchPage } from '@e2e/support';

const files = [
  { name: 'big.mov', mimeType: 'video/quicktime', buffer: Buffer.alloc(3000) },
  { name: 'small.txt', mimeType: 'text/plain', buffer: Buffer.alloc(100) },
  { name: 'photo.jpg', mimeType: 'image/jpeg', buffer: Buffer.alloc(900) },
];

test('ranks chosen files by size', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'files/folder-size-analyzer');
  await page.locator('input[type="file"]:not([webkitdirectory])').setInputFiles(files);
  await expect(page.getByText('in 3 files and 0 folders.', { exact: false })).toBeVisible();
  const firstRow = page.getByRole('table').first().getByRole('row').nth(1);
  await expect(firstRow).toContainText('big.mov');
  watch.assertClean();
});

test('the overview groups the same files by kind', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'files/folder-overview');
  await page.locator('input[type="file"]:not([webkitdirectory])').setInputFiles(files);
  await expect(page.getByRole('cell', { name: 'Video', exact: true })).toBeVisible();
  await expect(page.getByRole('cell', { name: '.jpg', exact: true })).toBeVisible();
  watch.assertClean();
});
