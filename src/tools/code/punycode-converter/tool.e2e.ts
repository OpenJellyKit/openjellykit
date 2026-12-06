import { expect, openTool, test, watchPage } from '@e2e/support';

test('converts names both ways and explains a line it cannot convert', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'code/punycode-converter');
  const input = page.getByRole('textbox', { name: 'Domain names' });
  const result = page.getByRole('textbox', { name: 'Result' });
  await input.fill('München.de\nhttps://bücher.example/a?b=ü');
  await expect(result).toHaveValue('xn--mnchen-3ya.de\nhttps://xn--bcher-kva.example/a?b=ü');
  await page.getByRole('radio', { name: 'To Unicode' }).check({ force: true });
  await input.fill('xn--mnchen-3ya.de\nxn--zz!.com');
  await expect(result).toHaveValue('münchen.de\nxn--zz!.com');
  await expect(page.getByText(/Line 2: “xn--zz!” is not valid Punycode/)).toBeVisible();
  watch.assertClean();
});
