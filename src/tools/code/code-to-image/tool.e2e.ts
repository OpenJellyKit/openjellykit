import { expect, openTool, test, watchPage } from '@e2e/support';

test('draws the sample, then highlights another language without errors', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'code/code-to-image');
  const preview = page.getByRole('img', { name: /lines of TypeScript code/ });
  await expect(preview).toBeVisible();
  await page.getByRole('combobox', { name: 'Language' }).selectOption('python');
  await page
    .getByRole('textbox', { name: 'Code' })
    .fill('def greet(name):\n    return f"hi {name}"\n');
  await expect(page.getByRole('img', { name: /2 lines of Python code/ })).toBeVisible();
  watch.assertClean();
});
