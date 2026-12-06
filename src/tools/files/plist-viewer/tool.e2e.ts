import { expect, openTool, test, watchPage } from '@e2e/support';

// {'name': 'Café', 'on': True, 'list': [1, 'two']} written by Python's plistlib as a binary plist.
const BINARY = Buffer.from(
  '62706c6973743030d3010203040506546e616d65526f6e546c6973746400430061006600e909a2070810015374776f' +
    '080f14171c2526292b000000000000010100000000000000090000000000000000000000000000002f',
  'hex',
);

test('reads a binary plist and shows it as XML and JSON', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'files/plist-viewer');
  await page.locator('input[type="file"]').setInputFiles({
    name: 'Settings.plist',
    mimeType: 'application/x-plist',
    buffer: BINARY,
  });
  await expect(page.getByText('Binary property list', { exact: false }).first()).toBeVisible();
  await expect(page.getByText('<key>name</key>', { exact: false })).toBeVisible();
  await page.getByText('JSON', { exact: true }).click();
  await expect(page.getByText('"name": "Café"', { exact: false })).toBeVisible();
  watch.assertClean();
});
