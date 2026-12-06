import { expect, openTool, test, watchPage } from '@e2e/support';

test('renders the sample notebook without loading anything', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'files/notebook-viewer');
  await page.getByRole('button', { name: 'Open a sample notebook' }).click();
  await expect(page.getByRole('heading', { name: 'Coffee stand sales' })).toBeVisible();
  await expect(page.getByText('Tue: 45 cups, 99.00 EUR')).toBeVisible();
  await expect(page.getByRole('img', { name: 'Image output of cell 3' })).toBeVisible();
  await expect(page.getByText("KeyError: 'Thu'", { exact: true })).toBeVisible();
  await page.getByRole('switch', { name: 'Show code' }).click();
  await expect(page.getByText('In [1]')).toHaveCount(0);
  watch.assertClean();
});

test('does not fetch an image a notebook links from the web', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'files/notebook-viewer');
  const notebook = {
    nbformat: 4,
    nbformat_minor: 5,
    metadata: {},
    cells: [
      { cell_type: 'markdown', metadata: {}, source: '![tracker](https://example.com/p.png)' },
    ],
  };
  await page.locator('input[type="file"]').setInputFiles({
    name: 'remote.ipynb',
    mimeType: 'application/x-ipynb+json',
    buffer: Buffer.from(JSON.stringify(notebook)),
  });
  await expect(page.getByText('[image from the web, not loaded: tracker]')).toBeVisible();
  watch.assertClean();
});
