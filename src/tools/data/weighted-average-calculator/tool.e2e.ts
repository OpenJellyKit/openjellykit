import { expect, openTool, test, watchPage } from '@e2e/support';

test('weights the sample and reacts to new input', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'data/weighted-average-calculator');
  await expect(page.getByText('1,130 ÷ 13 = 86.9230769230769')).toBeVisible();
  const input = page.getByRole('textbox', { name: 'Values and weights' });
  await input.fill('Quiz 70 20%\nExam 90 80%');
  await expect(page.getByText('8,600 ÷ 100 = 86')).toBeVisible();
  await input.fill('Quiz 70 -1');
  await expect(page.getByText('The weight on line 1 is negative.')).toBeVisible();
  watch.assertClean();
});
