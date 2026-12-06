import { expect, openTool, test, watchPage } from '@e2e/support';

test('generates paragraphs that start with the classic opening', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'text/lorem-ipsum-generator');
  const result = page.getByRole('textbox', { name: 'Generated placeholder text' });
  await expect(result).toHaveValue(/^Lorem ipsum dolor sit amet, consectetur adipiscing elit\./);
  expect((await result.inputValue()).split('\n\n')).toHaveLength(3);
  watch.assertClean();
});
