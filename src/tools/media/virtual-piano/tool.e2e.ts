import { expect, openTool, test, watchPage } from '@e2e/support';

test('plays a key held by pointer and lets it go', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'media/virtual-piano');
  const status = page.getByRole('status').filter({ hasText: /Playing|Ready/ });
  await expect(status).toHaveText('Ready. Nothing is playing.');
  const key = page.getByRole('button', { name: 'C4', exact: true });
  const box = await key.boundingBox();
  if (!box) throw new Error('The C4 key is not on screen.');
  await page.mouse.move(box.x + box.width / 2, box.y + box.height - 10);
  await page.mouse.down();
  await expect(status).toHaveText('Playing C4.');
  await page.mouse.up();
  await expect(status).toHaveText('Ready. Nothing is playing.');
  watch.assertClean();
});

test('plays from the computer keyboard, with the space bar as a pedal', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'media/virtual-piano');
  const status = page.getByRole('status').filter({ hasText: /Playing|Ready|Sustain/ });
  await page.getByRole('group', { name: /^Piano keyboard/ }).focus();
  await page.keyboard.down('a');
  await page.keyboard.down('d');
  await expect(status).toHaveText('Playing C3, E3.');
  await page.keyboard.down(' ');
  await page.keyboard.up('a');
  await page.keyboard.up('d');
  await expect(status).toHaveText('Playing C3, E3.');
  await page.keyboard.up(' ');
  await expect(status).toHaveText('Ready. Nothing is playing.');
  await page.keyboard.press('x');
  await expect(page.getByRole('button', { name: 'C6', exact: true })).toBeVisible();
  watch.assertClean();
});
