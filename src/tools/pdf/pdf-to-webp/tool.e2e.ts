import { canEncode, expect, makePdf, openTool, savedFile, test, watchPage } from '@e2e/support';

test('saves WebP, or PNG where the browser cannot write WebP', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'pdf/pdf-to-webp');
  const webp = await canEncode(page, 'image/webp');
  await page.getByRole('combobox', { name: 'Resolution' }).selectOption('72');
  await page
    .locator('input[type="file"]')
    .setInputFiles({ name: 'one.pdf', mimeType: 'application/pdf', buffer: await makePdf(1, 300) });
  await page.getByRole('button', { name: 'Convert to WebP' }).click();
  const name = webp ? 'one-page-01.webp' : 'one-page-01.png';
  const download = page.getByRole('button', { name: `Save ${name}`, exact: true });
  await expect(download).toBeVisible({ timeout: 30_000 });
  const saved = await savedFile(page, () => download.click());
  if (webp) {
    expect(saved.bytes.subarray(0, 4).toString('latin1')).toBe('RIFF');
    expect(saved.bytes.subarray(8, 12).toString('latin1')).toBe('WEBP');
  } else {
    expect(saved.bytes.subarray(1, 4).toString('latin1')).toBe('PNG');
  }
  watch.assertClean();
});

test('stops with a plain message when WebP is unavailable and the fallback is off', async ({
  page,
}) => {
  await openTool(page, 'pdf/pdf-to-webp');
  test.skip(await canEncode(page, 'image/webp'), 'This browser writes WebP.');
  // Said before any work starts.
  await expect(
    page.getByText('WebP cannot be written in this browser, so pages are saved as PNG'),
  ).toBeVisible();
  await page.getByRole('switch', { name: /Save PNG instead/ }).click();
  await page
    .locator('input[type="file"]')
    .setInputFiles({ name: 'one.pdf', mimeType: 'application/pdf', buffer: await makePdf(1, 300) });
  await page.getByRole('button', { name: 'Convert to WebP' }).click();
  await expect(page.getByText('This browser cannot save WebP images.')).toBeVisible();
});
