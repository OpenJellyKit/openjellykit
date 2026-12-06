import { expect, openTool, test, watchPage } from '@e2e/support';

/*
 * This route is a preset of code/base64. What is worth testing here is what
 * the preset adds: the page is its own, the tool opens in "decode", and
 * everything the host can do is still there.
 */

test('opens the Base64 tool ready to decode, under its own title', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'code/base64-decoder');
  await expect(page.locator('h1')).toHaveText('Base64 Decoder');
  await expect(page.locator('[data-tool="code/base64-decoder"]')).toHaveAttribute(
    'data-tool-host',
    'code/base64',
  );

  // Decoding is selected without anyone touching the options.
  await expect(page.getByRole('radio', { name: 'Decode' })).toBeChecked();
  await page.getByRole('textbox', { name: 'Input' }).fill('aMOpbGxvIHfDtnJsZCDwn5GL');
  await expect(page.getByRole('textbox', { name: 'Result' })).toHaveValue('héllo wörld 👋');
  watch.assertClean();
});

test('keeps the host’s other options, and says what is wrong with a bad string', async ({
  page,
}) => {
  await openTool(page, 'code/base64-decoder');
  await page.getByRole('textbox', { name: 'Input' }).fill('Zm9v!');
  await expect(page.getByRole('main').getByRole('alert')).toContainText(
    'That is not valid Base64.',
  );

  // The direction can still be changed: a preset chooses where the tool starts.
  await page.getByText('Encode', { exact: true }).click();
  await page.getByRole('textbox', { name: 'Input' }).fill('foo');
  await expect(page.getByRole('textbox', { name: 'Result' })).toHaveValue('Zm9v');
  await expect(page.getByRole('switch', { name: 'URL-safe output' })).toBeVisible();
});

test('offers the full tool first among its related tools', async ({ page }) => {
  await page.goto('/code/base64-decoder/');
  const related = page.getByRole('complementary').getByRole('link');
  await expect(related.first()).toContainText('Base64 Encoder & Decoder');
  // And the full tool leads to this route.
  await page.goto('/code/base64/');
  await expect(
    page.getByRole('complementary').getByRole('link', { name: /Base64 Decoder/ }),
  ).toBeVisible();
});
