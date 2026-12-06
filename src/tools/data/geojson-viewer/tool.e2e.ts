import { expect, openTool, test, watchPage } from '@e2e/support';

test('draws the sample, steps through features and reports problems', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'data/geojson-viewer');
  await page.getByRole('button', { name: 'Load a sample' }).click();
  await expect(page.getByText('Valid GeoJSON with 4 features.')).toBeVisible();
  await expect(page.getByRole('img', { name: /A map of 4 features/ })).toBeVisible();

  await page.getByRole('button', { name: 'Next feature' }).click();
  await expect(page.getByText('Feature 1 of 4: Riverside Park')).toBeVisible();
  await expect(page.getByText('area_ha', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Previous feature' }).click();
  await expect(page.getByText('Feature 4 of 4: Bike racks')).toBeVisible();

  await page
    .getByRole('textbox', { name: 'GeoJSON text' })
    .fill(
      '{"type":"Feature","properties":{},"geometry":{"type":"Polygon","coordinates":[[[0,0],[1,0],[1,1],[0,1]]]}}',
    );
  await expect(page.getByText('1 error found. 1 feature could be read.')).toBeVisible();
  await expect(page.getByText(/This polygon ring is not closed/)).toBeVisible();

  await page.getByRole('textbox', { name: 'GeoJSON text' }).fill('{"type":');
  await expect(page.getByText('This is not valid JSON, so it cannot be GeoJSON.')).toBeVisible();
  watch.assertClean();
});
