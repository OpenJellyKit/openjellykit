import { expect, openTool, test, watchPage } from '@e2e/support';

/*
 * This route is a preset of design/css-clamp-generator: the same calculator,
 * opened on a font-size from 16px to 20px.
 */

test('starts on a font-size declaration and previews the text', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'design/responsive-font-calculator');
  await expect(page.locator('h1')).toHaveText('Responsive Font Size Calculator');
  // slope 4 / 920 → 0.4348vw; intercept 16 − 1.5652 = 14.4348px = 0.9022rem
  await expect(
    page.getByText('font-size: clamp(1rem, 0.9022rem + 0.4348vw, 1.25rem);').first(),
  ).toBeVisible();
  await expect(page.getByText('At 820px wide: 18px')).toBeVisible();

  await page.getByRole('textbox', { name: 'Size at the large viewport' }).fill('48');
  await expect(page.getByText(/The large size is 3 times the small one/)).toBeVisible();
  watch.assertClean();
});
