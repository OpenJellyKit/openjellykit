import { expect, openTool, savedFile, test, watchPage } from '@e2e/support';

test('creates a file of the exact size asked for', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'files/dummy-file-generator');
  await page.getByLabel('Size', { exact: true }).fill('1.5');
  await page.getByLabel('Size', { exact: true }).press('Tab');
  await page.getByLabel('Unit', { exact: true }).selectOption('KB');
  await page.getByText('Repeated text', { exact: true }).click();
  await expect(page.getByText('Exactly 1,500 bytes.')).toBeVisible();
  await page.getByRole('button', { name: 'Create file' }).click();
  const file = await savedFile(page, () => page.getByRole('button', { name: 'Download' }).click());
  expect(file.name).toBe('text-1_5KB.txt');
  expect(file.bytes.length).toBe(1500);
  expect(file.bytes.toString('utf8').startsWith('The quick brown fox')).toBe(true);
  watch.assertClean();
});

test('explains a size that is not a whole number of bytes', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'files/dummy-file-generator');
  await page.getByLabel('Unit', { exact: true }).selectOption('B');
  await page.getByLabel('Size', { exact: true }).fill('2.5');
  await page.getByLabel('Size', { exact: true }).press('Tab');
  await expect(
    page.getByText('That is 2.5 bytes. A file holds a whole number of bytes.'),
  ).toBeVisible();
  await expect(page.getByRole('button', { name: 'Create file' })).toBeDisabled();
  watch.assertClean();
});
