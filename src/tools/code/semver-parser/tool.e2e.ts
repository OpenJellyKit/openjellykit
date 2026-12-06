import { expect, openTool, test, watchPage } from '@e2e/support';

test('opens in parse mode and explains an invalid version', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'code/semver-parser');
  await expect(
    page.getByText('3.0.0-rc.2+build.20261204 is a valid semantic version').first(),
  ).toBeVisible();
  await page.getByRole('textbox', { name: 'Version' }).fill('1.02.0');
  await expect(
    page.getByText(
      'The minor number has a leading zero, which semantic versioning does not allow.',
    ),
  ).toBeVisible();
  watch.assertClean();
});
