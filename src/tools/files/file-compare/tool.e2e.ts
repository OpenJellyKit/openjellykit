import { expect, openTool, test, watchPage } from '@e2e/support';

test('finds the first differing byte of two files', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'files/file-compare');
  const inputs = page.locator('input[type=file]');
  await inputs.nth(0).setInputFiles({
    name: 'one.bin',
    mimeType: 'application/octet-stream',
    buffer: Buffer.from('hello world'),
  });
  await inputs.nth(1).setInputFiles({
    name: 'two.bin',
    mimeType: 'application/octet-stream',
    buffer: Buffer.from('hello wurld'),
  });
  await expect(page.getByText('The first difference is at byte 7.')).toBeVisible();
  watch.assertClean();
});
