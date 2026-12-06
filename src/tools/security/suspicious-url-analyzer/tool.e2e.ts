import { expect, openTool, test, watchPage } from '@e2e/support';

test('flags a lookalike link without opening or linking it', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'security/suspicious-url-analyzer');
  const main = page.getByRole('main');
  await page
    .getByRole('textbox', { name: 'Link to check' })
    .fill('http://www.example.com@аpple.example.net:8080/‮gnp.exe');
  await expect(main).toContainText('Lookalike letters');
  await expect(main).toContainText('reads as “apple”');
  await expect(main).toContainText('Text before @');
  await expect(main).toContainText('⟨U+202E⟩');
  await expect(main).toContainText('High risk');
  await expect(page.locator('main a[href*="example.net"]')).toHaveCount(0);

  await page.getByRole('textbox', { name: 'Link to check' }).fill('not a link at all');
  await expect(main).toContainText('This cannot be read as a link.');
  watch.assertClean();
});
