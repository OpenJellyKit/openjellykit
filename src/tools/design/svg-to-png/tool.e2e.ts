import { canEncode, expect, openTool, pngSize, savedFile, test, watchPage } from '@e2e/support';

const ICON = Buffer.from(
  '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="16"><rect width="24" height="16" fill="#c00"/></svg>',
);
const BARE = Buffer.from('<svg viewBox="0 0 10 5"><circle cx="5" cy="2.5" r="2"/></svg>');

test('draws an SVG at twice its size as a PNG', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'design/svg-to-png');
  await page
    .locator('input[type="file"]')
    .setInputFiles({ name: 'icon.svg', mimeType: 'image/svg+xml', buffer: ICON });
  await expect(page.getByText('24 × 16 px')).toBeVisible();
  await page.getByRole('button', { name: 'Convert', exact: true }).click();
  const saved = await savedFile(page, () =>
    page.getByRole('button', { name: 'Save icon.png', exact: true }).click(),
  );
  expect(saved.name).toBe('icon.png');
  expect(pngSize(saved.bytes)).toEqual({ width: 48, height: 32 });
  watch.assertClean();
});

test('fits an exact width on an SVG with no size or namespace', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'design/svg-to-png');
  // The size choice is a radio group: arrow keys move the selection.
  await page.getByRole('radio', { name: 'Scale' }).focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.getByRole('radio', { name: 'Width' })).toBeChecked();
  await page.getByRole('textbox', { name: 'Width' }).fill('300');
  await page
    .locator('input[type="file"]')
    .setInputFiles({ name: 'dot.svg', mimeType: 'image/svg+xml', buffer: BARE });
  await page.getByRole('button', { name: 'Convert', exact: true }).click();
  const saved = await savedFile(page, () =>
    page.getByRole('button', { name: 'Save dot.png', exact: true }).click(),
  );
  expect(pngSize(saved.bytes)).toEqual({ width: 300, height: 150 });
  watch.assertClean();
});

test('offers WebP only where this browser writes it, and says so', async ({ page }) => {
  await openTool(page, 'design/svg-to-png');
  test.skip(await canEncode(page, 'image/webp'), 'this browser writes WebP');
  await expect(page.getByRole('option', { name: 'WebP' })).toHaveCount(0);
  await expect(
    page.getByText('This browser cannot save WebP images, so that format is not offered here.'),
  ).toBeVisible();
  await page
    .locator('input[type="file"]')
    .setInputFiles({ name: 'icon.svg', mimeType: 'image/svg+xml', buffer: ICON });
  await page.getByRole('button', { name: 'Convert', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Download icon.png' })).toBeVisible();
});
