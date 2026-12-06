import { expect, makePng, openTool, pdfPageWidths, savedFile, test } from '@e2e/support';

test('shows the poster size and resolution, then writes one page per sheet', async ({ page }) => {
  await openTool(page, 'image/poster-splitter');
  await page
    .locator('input[type="file"]')
    .setInputFiles({ name: 'map.png', mimeType: 'image/png', buffer: makePng(1500, 1000) });
  await page.getByRole('radio', { name: 'Portrait' }).check({ force: true });
  // 3 A4 sheets across with 10 mm margins and overlaps: 3 × 190 − 2 × 10 = 550 mm wide.
  await expect(
    page.getByText('A 55 × 36.7 cm poster on 6 sheets, at 69 pixels per inch.'),
  ).toBeVisible();
  await expect(page.getByText(/will look soft or blocky up close/)).toBeVisible();
  await expect(
    page.getByRole('img', { name: 'The picture divided into 3 by 2 sheets' }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Make the PDF' }).click();
  await expect(page.getByText(/Your poster PDF is ready: 6 sheets/)).toBeVisible();
  const file = await savedFile(page, () =>
    page.getByRole('button', { name: 'Download PDF' }).click(),
  );
  expect(file.name).toBe('map-poster-3x2.pdf');
  const widths = await pdfPageWidths(file.bytes);
  // The assembly page, then six A4 portrait sheets.
  expect(widths).toHaveLength(7);
  for (const width of widths) expect(width).toBeCloseTo(595.28, 1);
});

test('refuses a file that is not an image, in words', async ({ page }) => {
  await openTool(page, 'image/poster-splitter');
  await page.locator('input[type="file"]').setInputFiles({
    name: 'notes.png',
    mimeType: 'image/png',
    buffer: Buffer.from('these are notes, not a picture'),
  });
  // Announced as an alert, and in words: the route announcer is an alert too, so match the text.
  await expect(
    page.getByRole('alert').filter({ hasText: 'This file is not an image this tool can read.' }),
  ).toBeVisible();
  await expect(page.getByRole('button', { name: 'Make the PDF' })).toBeDisabled();
});
