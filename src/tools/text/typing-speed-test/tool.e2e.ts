import { expect, openTool, test, watchPage } from '@e2e/support';

test('scores a finished custom text', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'text/typing-speed-test');
  await page.getByText('My own text', { exact: true }).click();
  await expect(page.getByRole('radio', { name: 'My own text' })).toBeChecked();
  await page.getByRole('textbox', { name: 'Your practice text' }).fill('the cat sat');
  const box = page.getByRole('textbox', { name: 'Your typing' });
  await box.click();
  await page.keyboard.type('the cax');
  await page.keyboard.press('Backspace');
  await page.keyboard.type('t sat');
  await expect(page.getByText(/words per minute at 91\.7% accuracy\./)).toBeVisible();
  await expect(page.getByRole('table')).toBeVisible();
  await expect(box).toHaveAttribute('readonly', '');
  watch.assertClean();
});

test('starts over with Restart', async ({ page }) => {
  await openTool(page, 'text/typing-speed-test');
  const box = page.getByRole('textbox', { name: 'Your typing' });
  await box.click();
  await page.keyboard.type('xyz');
  await expect(box).toHaveValue('xyz');
  await page.getByRole('button', { name: 'Restart' }).click();
  await expect(box).toHaveValue('');
});
