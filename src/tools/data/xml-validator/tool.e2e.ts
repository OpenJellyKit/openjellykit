import { expect, openTool, test, watchPage } from '@e2e/support';

test('confirms well-formed XML and points to the first error', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'data/xml-validator');
  const input = page.getByRole('textbox', { name: 'XML' });
  await input.fill('<a><b x="1"/></a>');
  await expect(page.getByText('Well-formed XML. The root element is <a>.')).toBeVisible();
  await input.fill('<a>\n  <b></a>');
  await expect(
    page.getByText('Not well-formed: the first problem is on line 2, column 6.'),
  ).toBeVisible();
  watch.assertClean();
});
