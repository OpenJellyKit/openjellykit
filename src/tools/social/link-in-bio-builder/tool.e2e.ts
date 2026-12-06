import { expect, openTool, savedFile, test, watchPage } from '@e2e/support';

test('downloads a self-contained page with every link', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'social/link-in-bio-builder');
  await expect(page.getByRole('region', { name: /link page for Sam Rivera/ })).toBeVisible();
  const file = await savedFile(page, () =>
    page
      .getByRole('button', { name: /^Save index\.html/ })
      .first()
      .click(),
  );
  expect(file.name).toBe('index.html');
  const html = new TextDecoder().decode(file.bytes);
  expect(html).toContain('href="https://example.com/shop"');
  expect(html).not.toContain('<script');
  watch.assertClean();
});
