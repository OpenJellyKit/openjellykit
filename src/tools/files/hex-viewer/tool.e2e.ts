import { expect, openTool, test, watchPage } from '@e2e/support';

test('shows the bytes, jumps to an offset and finds text', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'files/hex-viewer');
  const body = Buffer.alloc(2000, 0x2e);
  body.write('Hello', 0);
  body.write('needle', 1500);
  await page.locator('input[type="file"]').setInputFiles({
    name: 'data.bin',
    mimeType: 'application/octet-stream',
    buffer: body,
  });
  await expect(
    page.getByText('Showing bytes 0x00000000 to 0x000001FF of', { exact: false }),
  ).toBeVisible();
  await page.getByRole('textbox', { name: 'Go to offset' }).fill('-1');
  await expect(page.getByText('Values at 0x000007CF')).toBeVisible();
  await page.getByRole('textbox', { name: 'Find', exact: true }).fill('needle');
  await page.getByRole('radio', { name: 'Text', exact: true }).check({ force: true });
  await page.getByRole('button', { name: 'Find next' }).click();
  await expect(page.getByText('Found at 0x000005DC', { exact: false })).toBeVisible();
  await expect(page.getByText('Values at 0x000005DC')).toBeVisible();
  watch.assertClean();
});
