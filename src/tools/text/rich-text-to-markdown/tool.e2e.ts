import { expect, openTool, test, watchPage } from '@e2e/support';

test('converts the Google Docs sample to Markdown', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'text/rich-text-to-markdown');
  await page.getByRole('button', { name: 'Load a sample' }).click();
  const output = page.getByRole('textbox', { name: 'Markdown' });
  await expect(output).toHaveValue(
    /^# Quarterly garden club update\n\nThe spring seed swap raised \*\*more than we expected\*\*/,
  );
  await expect(output).toHaveValue(/\| Timber order \| Priya \| 12 May \|/);
  await expect(output).toHaveValue(/\[club website\]\(https:\/\/example\.org\/garden-club\)/);
  await expect(page.getByText('Pasted with formatting')).toBeVisible();
  watch.assertClean();
});

test('converts typed plain text and says it had no formatting', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'text/rich-text-to-markdown');
  await page.getByRole('textbox', { name: 'Pasted content' }).fill('Price: 5 * 3\n\nDone');
  await expect(page.getByRole('textbox', { name: 'Markdown' })).toHaveValue(
    'Price: 5 \\* 3\n\nDone',
  );
  await expect(page.getByText(/This is plain text, with no formatting/)).toBeVisible();
  watch.assertClean();
});
