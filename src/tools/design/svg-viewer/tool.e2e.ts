import {
  expect,
  expectAccessible,
  expectNoSidewaysScroll,
  openTool,
  test,
  watchPage,
} from '@e2e/support';

test('draws the sample as an image and keeps its scripts from running', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'design/svg-viewer');
  await page.getByRole('button', { name: 'Load a sample SVG' }).click();
  const image = page.getByRole('img', { name: 'The SVG drawing, 240 by 240 pixels' });
  await expect(image).toBeVisible();
  await expect
    .poll(() => image.evaluate((element: HTMLImageElement) => element.naturalWidth))
    .toBeGreaterThan(0);
  await expect(page.getByText('240 × 240, 8 elements.')).toBeVisible();

  await page.evaluate(() => {
    (window as unknown as { svgRan?: boolean }).svgRan = false;
  });
  await page
    .getByRole('textbox', { name: 'SVG code to preview' })
    .fill(
      '<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" onload="parent.svgRan=true"><script>parent.svgRan=true</script><rect width="20" height="20"/></svg>',
    );
  await expect(page.getByText(/This SVG contains 1 script element/)).toBeVisible();
  await expect(page.getByRole('img', { name: 'The SVG drawing, 20 by 20 pixels' })).toBeVisible();
  expect(await page.evaluate(() => (window as unknown as { svgRan?: boolean }).svgRan)).toBe(false);

  await page.getByRole('combobox', { name: 'Zoom' }).selectOption('800');
  await expectNoSidewaysScroll(page, 'zoomed SVG');
  await expectAccessible(page, 'SVG preview');
  watch.assertClean();
});

test('reports broken markup in words', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'design/svg-viewer');
  await page.getByRole('textbox', { name: 'SVG code to preview' }).fill('<svg><rect></svg>');
  await expect(page.getByText('This is not well-formed SVG.', { exact: false })).toBeVisible();
  watch.assertClean();
});
