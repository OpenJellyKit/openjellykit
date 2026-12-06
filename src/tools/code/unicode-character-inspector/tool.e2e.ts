import { expect, openTool, test, watchPage } from '@e2e/support';

test('loads the Unicode tables on use and catches the spoofed word in the sample', async ({
  page,
}) => {
  const watch = watchPage(page);
  await openTool(page, 'code/unicode-character-inspector');
  await page.getByRole('button', { name: 'Load sample input' }).click();
  await expect(
    page.getByText('One word mixes scripts, the way spoofed names are made.'),
  ).toBeVisible();
  await expect(page.getByText('CYRILLIC SMALL LETTER A')).toBeVisible();
  await expect(page.getByText('ZERO WIDTH SPACE')).toBeVisible();

  await page.getByRole('radio', { name: 'Encodings' }).check({ force: true });
  await expect(page.getByText('F0 9F 91 A8')).toBeVisible();

  await page.getByRole('radio', { name: 'Graphemes' }).check({ force: true });
  await expect(
    page.getByText('MAN + ZERO WIDTH JOINER + WOMAN + ZERO WIDTH JOINER + GIRL'),
  ).toBeVisible();
  watch.assertClean();
});
