import { expect, openTool, test, watchPage } from '@e2e/support';

test('builds the sample invoice, prints only the document, and switches kinds', async ({
  page,
}) => {
  const watch = watchPage(page);
  await openTool(page, 'business/invoice-generator');

  const print = page.getByRole('button', { name: 'Print or save as PDF' });
  await expect(print).toBeDisabled();
  await page.getByRole('button', { name: 'Load a sample' }).click();

  const preview = page.getByRole('article', { name: 'Invoice' });
  await expect(preview.getByRole('row', { name: /^Total \$2,228\.87$/ })).toBeVisible();
  await expect(print).toBeEnabled();

  await page.emulateMedia({ media: 'print' });
  await expect(page.locator('.bd-print-root')).toBeVisible();
  await expect(page.locator('header').first()).toBeHidden();
  await page.emulateMedia({ media: 'screen' });
  await expect(page.locator('.bd-print-root')).toBeHidden();

  await page.getByRole('combobox', { name: 'Document' }).selectOption('packing-slip');
  const slip = page.getByRole('article', { name: 'Packing slip' });
  await expect(slip.getByRole('row', { name: /Total quantity 4/ })).toBeVisible();
  await expect(slip.getByText('$', { exact: false })).toHaveCount(0);

  watch.assertClean();
});

test('a typing mistake is reported with its line', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'business/invoice-generator');
  await page.getByRole('textbox', { name: 'Description' }).first().fill('Consulting');
  await page.getByRole('textbox', { name: 'Unit price' }).first().fill('1,234.50');
  await expect(page.getByRole('region', { name: 'Preview' }).getByRole('alert')).toContainText(
    'is not a number',
  );
  await expect(page.getByRole('region', { name: 'Preview' }).getByRole('alert')).toContainText(
    'On line 1.',
  );
  watch.assertClean();
});
