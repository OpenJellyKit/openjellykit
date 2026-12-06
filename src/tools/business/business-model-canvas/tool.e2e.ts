import { PDFDocument } from 'pdf-lib';
import { expect, openTool, savedFile, test, watchPage } from '@e2e/support';

test('fills the canvas from the example and exports Markdown, PNG and PDF', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'business/business-model-canvas');
  await page.getByRole('button', { name: 'Load an example' }).click();
  await expect(page.getByRole('textbox', { name: 'Key partners, note 1' })).toHaveValue(
    'Small-batch roasters',
  );

  await page.getByRole('button', { name: 'Add note to Customer segments' }).click();
  const added = page.getByRole('textbox', { name: 'Customer segments, note 3' });
  await expect(added).toBeFocused();
  await added.fill('Cafés that want a guest roast');

  const markdown = await savedFile(page, () =>
    page.getByRole('button', { name: 'Markdown', exact: true }).click(),
  );
  expect(markdown.name).toBe('bean-box-a-coffee-subscription.md');
  const text = markdown.bytes.toString('utf8');
  expect(text).toContain('## Customer segments');
  expect(text).toContain('- Cafés that want a guest roast');

  const png = await savedFile(page, () => page.getByRole('button', { name: 'PNG image' }).click());
  expect(png.bytes.subarray(1, 4).toString('latin1')).toBe('PNG');

  const pdf = await savedFile(page, () => page.getByRole('button', { name: 'PDF' }).click());
  expect((await PDFDocument.load(pdf.bytes)).getPageCount()).toBe(1);
  watch.assertClean();
});

test('the SWOT route starts on the SWOT grid and refuses an empty export', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'business/swot-analysis');
  await expect(page.getByRole('heading', { name: 'Strengths' })).toBeVisible();
  await page.getByRole('button', { name: 'PNG image' }).click();
  await expect(page.getByText('Add at least one note before exporting.')).toBeVisible();
  watch.assertClean();
});
