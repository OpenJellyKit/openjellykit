import { expect, openTool, test, watchPage } from '@e2e/support';

const editor = 'CSS to apply to the sample page';
const frame = 'Live preview of the sample page with your CSS';

test('restyles the sample page as the CSS changes', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'code/css-playground');
  const preview = page.frameLocator(`iframe[title="${frame}"]`);
  await expect(preview.locator('h1')).toHaveText('Three days along the coast path');

  await page.getByRole('textbox', { name: editor }).fill('h1 { color: rgb(200, 10, 20); }');
  await expect(preview.locator('h1')).toHaveCSS('color', 'rgb(200, 10, 20)');

  await page.getByRole('combobox', { name: 'Sample page', exact: true }).selectOption('cards');
  await expect(preview.locator('h1')).toHaveText('Plans for every team size');
  await expect(preview.locator('h1')).toHaveCSS('color', 'rgb(200, 10, 20)');
  watch.assertClean();
});

test('points out a block that is never closed', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'code/css-playground');
  await page.getByRole('textbox', { name: editor }).fill('a { color: red; }\nb {\n  margin: 0;');
  await expect(page.getByText('Line 2: a “{” opened here has no matching “}”.')).toBeVisible();
  watch.assertClean();
});

test('cannot be broken out of by the CSS', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'code/css-playground');
  await page
    .getByRole('textbox', { name: editor })
    .fill(
      'h1 { color: rgb(1, 2, 3) }</style><p id="escaped">out</p><script>document.title="x"</script>',
    );
  const preview = page.frameLocator(`iframe[title="${frame}"]`);
  await expect(preview.locator('h1')).toHaveCSS('color', 'rgb(1, 2, 3)');
  await expect(preview.locator('#escaped')).toHaveCount(0);
  watch.assertClean();
});
