import { expect, openTool, test, watchPage } from '@e2e/support';

test('reports a shortcut and logs it', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'code/keyboard-event-inspector');
  const box = page.getByRole('textbox', { name: 'Key capture: press keys here' });
  await box.focus();
  await page.keyboard.press('Shift+KeyK');
  await expect(page.getByText('Pressed Shift + K').first()).toBeVisible();
  await expect(page.getByText("event.code === 'KeyK'")).toBeVisible();
  await expect(box).toHaveValue('');
  await page.keyboard.press('Tab');
  await expect(box).not.toBeFocused();
  watch.assertClean();
});
