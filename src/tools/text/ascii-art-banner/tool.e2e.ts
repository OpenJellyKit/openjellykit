import { expect, openTool, savedFile, test } from '@e2e/support';

test('draws the sample, switches font and lists left-out characters', async ({ page }) => {
  await openTool(page, 'text/ascii-art-banner');
  // Read out as the text it spells, not character by character.
  const banner = page.getByRole('img', { name: /^Banner reading: / });
  await expect(banner).toHaveAccessibleName('Banner reading: Hello, world');
  // The default font, Letter, draws in plain ASCII, as the tool's name says.
  await expect(page.getByText(/Font by Francesco Poli/)).toBeVisible();
  await expect(banner).toContainText('H   H');
  expect(await banner.textContent()).toMatch(/^[\x20-\x7e\n]+$/);

  const font = page.getByRole('combobox', { name: 'Font', exact: true });
  await font.selectOption('ansi-compact');
  await expect(banner).toContainText('█');
  await expect(page.getByText(/Drawn with Unicode block or line characters/)).toBeVisible();

  await font.selectOption('letter');
  await expect(page.getByText(/Font by Francesco Poli/)).toBeVisible();
  const text = page.getByRole('textbox', { name: 'Text', exact: true });
  await text.fill('Hé');
  await expect(banner).toHaveAccessibleName('Banner reading: H');
  await expect(banner).toContainText('HHHHH');
  await expect(
    page.getByText('Left out 1 character this font has no letter for: é.'),
  ).toBeVisible();

  await page.getByRole('combobox', { name: 'Comment marks' }).selectOption('hash');
  await expect(banner).toContainText('# H   H');

  const file = await savedFile(page, () => page.getByRole('button', { name: 'Download' }).click());
  expect(file.savedAs).toBe('banner.txt');
  const saved = file.bytes.toString('utf8');
  expect(saved).toContain('# HHHHH');
  for (const line of saved.split('\n')) expect(line).toBe(line.trimEnd());
});

test('says so when the font has none of the characters', async ({ page }) => {
  await openTool(page, 'text/ascii-art-banner');
  await page.getByRole('combobox', { name: 'Font', exact: true }).selectOption('letter');
  await page.getByRole('textbox', { name: 'Text', exact: true }).fill('日本');
  // The page has a second alert, the route announcer, so the one with the message is picked.
  await expect(
    page.getByRole('alert').filter({ hasText: 'so there is nothing to draw' }),
  ).toBeVisible();
});
