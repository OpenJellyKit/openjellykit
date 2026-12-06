import { expect, openTool, test, watchPage } from '@e2e/support';

// A preset of calc/week-number: it opens with the date empty, meaning today.
test('opens on the current year, then counts any year asked for', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'calc/weeks-in-a-year');
  const date = page.getByRole('textbox', { name: 'Date or ISO week' });
  await expect(date).toHaveValue('');
  const year = await page.evaluate(() => new Date().getFullYear());
  await expect(page.getByText(`The year ${year}`)).toBeVisible();
  await expect(page.getByText('An empty date means today')).toBeVisible();

  await date.fill('2032-06-01');
  await expect(page.getByText('The year 2032')).toBeVisible();
  await expect(page.getByText('2032 has 53 ISO weeks')).toBeVisible();
  await expect(page.getByText('52 weeks and 2 days', { exact: true })).toBeVisible();

  await date.fill('2025-06-01');
  await expect(page.getByText('52 weeks and 1 day', { exact: true })).toBeVisible();
  watch.assertClean();
});
