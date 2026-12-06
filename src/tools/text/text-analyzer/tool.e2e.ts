import { expect, openTool, test, watchPage } from '@e2e/support';

test('reports words, sentences and readability', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'text/text-analyzer');
  await page
    .getByRole('textbox', { name: 'Text' })
    .fill('The cat sat on the mat. The cat slept!\n\nA dog barked.');
  await expect(page.getByText('12 words in 3 sentences.').first()).toBeVisible();
  await expect(page.getByText('Flesch reading ease').first()).toBeVisible();
  watch.assertClean();
});

test('the character counter route starts on the characters report', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'text/character-counter');
  await page.getByRole('textbox', { name: 'Text' }).fill('🇫🇷 é');
  await expect(page.getByText('3 characters.').first()).toBeVisible();
  await expect(page.getByText('UTF-8 bytes').first()).toBeVisible();
  watch.assertClean();
});
