import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, openTool, test, watchPage } from '@e2e/support';

const fonts = join(process.cwd(), 'node_modules/geist/dist/fonts/geist-sans');

test('reads a WOFF2 font and shows its details, specimen and characters', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'design/font-preview');
  await page.locator('input[type="file"]').setInputFiles({
    name: 'Geist-Regular.woff2',
    mimeType: 'font/woff2',
    buffer: readFileSync(join(fonts, 'Geist-Regular.woff2')),
  });
  await expect(page.getByText('Geist Regular, WOFF2').first()).toBeVisible();
  await expect(page.getByText('U+0041')).toBeVisible();
  await page.getByRole('textbox', { name: 'Sample text' }).fill('Hamburgefonstiv');
  await expect(page.getByText('Hamburgefonstiv').first()).toBeVisible();
  watch.assertClean();
});

test('refuses a file that is not a font, in words', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'design/font-preview');
  await page.locator('input[type="file"]').setInputFiles({
    name: 'notes.ttf',
    mimeType: 'font/ttf',
    buffer: Buffer.from('These are not the glyphs you are looking for.'),
  });
  await expect(
    page.getByRole('alert').filter({ hasText: 'This file is not a font this tool can read.' }),
  ).toBeVisible();
  watch.assertClean();
});
