import { expect, openTool, test, watchPage } from '@e2e/support';

test('groups files with the same content', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'files/duplicate-file-finder');
  const file = (name: string, text: string) => ({
    name,
    mimeType: 'text/plain',
    buffer: Buffer.from(text),
  });
  await page
    .locator('input[type=file]')
    .last()
    .setInputFiles([
      file('notes.txt', 'the same words'),
      file('notes copy.txt', 'the same words'),
      file('other.txt', 'not the same!!'),
    ]);
  await expect(
    page.getByText('Found 1 group of identical files: 1 extra copy, taking 14 B.'),
  ).toBeVisible();
  await expect(page.getByRole('cell', { name: 'notes copy.txt' })).toBeVisible();
  watch.assertClean();
});
