import { PDFDocument, StandardFonts } from 'pdf-lib';
import { expect, openTool, savedFile, test, watchPage } from '@e2e/support';

test('writes headings, lists and paragraphs, escaped', async ({ page }) => {
  const watch = watchPage(page);
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const sheet = pdf.addPage([595.28, 841.89]);
  sheet.drawText('Trip *plan*', { x: 72, y: 760, size: 24, font });
  sheet.drawText('Pack light and leave early on the first', { x: 72, y: 720, size: 11, font });
  sheet.drawText('morning, before the roads fill up.', { x: 72, y: 706, size: 11, font });
  sheet.drawText('- Map', { x: 72, y: 686, size: 11, font });
  sheet.drawText('- Snacks', { x: 72, y: 672, size: 11, font });
  await openTool(page, 'pdf/pdf-to-markdown');
  await page.locator('input[type="file"]').setInputFiles({
    name: 'trip.pdf',
    mimeType: 'application/pdf',
    buffer: Buffer.from(await pdf.save()),
  });
  await page.getByRole('button', { name: 'Convert to Markdown' }).click();
  const download = page.getByRole('button', { name: 'Save trip.md', exact: true });
  await expect(download).toBeVisible({ timeout: 30_000 });
  const markdown = (await savedFile(page, () => download.click())).bytes.toString('utf8');
  expect(markdown).toBe(
    '# Trip \\*plan\\*\n\nPack light and leave early on the first morning, before the roads fill up.\n\n- Map\n- Snacks\n',
  );
  watch.assertClean();
});
