import { expect, openTool, test, watchPage } from '@e2e/support';

test('reports size and flags a script without running it', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'design/svg-inspector');
  await page
    .getByRole('textbox', { name: 'SVG markup' })
    .fill(
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 20" onload="window.__ran = true">' +
        '<script>window.__ran = true</script><rect width="40" height="20"/></svg>',
    );
  const main = page.getByRole('main');
  await expect(main).toContainText('40 × 20 px');
  await expect(main).toContainText('Script element');
  await expect(main).toContainText('Event handler attribute');
  expect(await page.evaluate(() => (window as { __ran?: boolean }).__ran)).toBeUndefined();
  watch.assertClean();
});

test('gives the line of malformed markup', async ({ page }) => {
  await openTool(page, 'design/svg-inspector');
  await page.getByRole('textbox', { name: 'SVG markup' }).fill('<svg>\n<g>\n</svg>');
  await expect(page.getByRole('main').getByRole('alert')).toContainText('Line 3');
});
