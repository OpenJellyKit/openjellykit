import { expect, openTool, test, watchPage } from '@e2e/support';

test('spells out text and reads it back', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'text/nato-phonetic-alphabet');
  await page.getByRole('textbox', { name: 'Input' }).fill('QX7');
  await expect(page.getByRole('textbox', { name: 'Spelled out' })).toHaveValue(
    'Quebec X-ray Seven',
  );
  await page.getByText('Code words to text', { exact: true }).click();
  await page.getByRole('textbox', { name: 'Input' }).fill('Hotel India / Alpha');
  await expect(page.getByRole('textbox', { name: 'Spelled out' })).toHaveValue('HI A');
  watch.assertClean();
});
