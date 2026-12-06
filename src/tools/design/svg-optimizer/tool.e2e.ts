import { expect, openTool, test, watchPage } from '@e2e/support';

test('optimizes markup and previews both versions', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'design/svg-optimizer');
  await page
    .getByRole('textbox', { name: 'Original SVG' })
    .fill(
      '<?xml version="1.0"?><!-- editor --><svg xmlns="http://www.w3.org/2000/svg" width="10" height="10">' +
        '<metadata>x</metadata><rect width="10.000000" height="10.000000" fill="#ff0000"/></svg>',
    );
  await expect(page.getByRole('textbox', { name: 'Optimized SVG' })).toHaveValue(
    /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" width="10" height="10"><[^>]*fill="red"[^>]*\/><\/svg>$/,
  );
  await expect(
    page.getByRole('img', { name: 'The original SVG, drawn as an image' }),
  ).toBeVisible();
  await expect(
    page.getByRole('img', { name: 'The optimized SVG, drawn as an image' }),
  ).toBeVisible();
  watch.assertClean();
});
