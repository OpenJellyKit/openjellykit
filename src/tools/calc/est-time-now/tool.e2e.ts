import { expect, openTool, test, watchPage } from '@e2e/support';

// Either name and either sentence may be in force, so the test holds across a clock change.
test('opens on New York with the name in force and the next clock change', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'calc/est-time-now');
  const card = page
    .getByRole('listitem')
    .filter({ has: page.getByRole('heading', { name: 'New York' }) });
  await expect(card).toHaveCount(1);
  await expect(
    card.getByText(
      /^(E[SD]T \(Eastern (Standard|Daylight) Time\)|Eastern (Standard|Daylight) Time)$/,
    ),
  ).toBeVisible();
  await expect(
    card.getByText(
      /^(Daylight saving time|Standard time) until \w{3} \d{4}-\d{2}-\d{2} at 02:00, when clocks go (back|forward) 1 h\.$/,
    ),
  ).toBeVisible();
  await expect(card.getByText(/^UTC−0\d:00$/)).toBeVisible();
  watch.assertClean();
});
