import { expect, openTool, test, watchPage } from '@e2e/support';

test('splits the sample into sentences, or says the browser cannot speak', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'media/text-to-speech');
  const unsupported = page.getByText('This browser cannot read text aloud.');
  const sample = page.getByRole('button', { name: 'Use a sample' });
  await expect(sample.or(unsupported)).toBeVisible();
  if (await unsupported.isVisible()) {
    watch.assertClean();
    return;
  }

  await sample.click();
  await expect(page.getByRole('textbox', { name: 'Text to read aloud' })).toHaveValue(
    /^The ferry leaves/,
  );
  await expect(page.getByRole('document', { name: /sentence being read/ })).toContainText(
    'serves breakfast until nine?',
  );
  // Voices may take a moment to load; the count shows once they have (or were found missing).
  await expect(page.getByRole('status').filter({ hasText: '5 sentences to read.' })).toBeVisible({
    timeout: 10_000,
  });
  watch.assertClean();
});
