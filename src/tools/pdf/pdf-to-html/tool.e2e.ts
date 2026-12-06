import { PDFDocument, StandardFonts } from 'pdf-lib';
import { expect, openTool, savedFile, test, watchPage } from '@e2e/support';

test('writes headings and paragraphs, escaped', async ({ page }) => {
  const watch = watchPage(page);
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const sheet = pdf.addPage([595.28, 841.89]);
  sheet.drawText('Annual <Report>', { x: 72, y: 760, size: 24, font });
  sheet.drawText('Revenue grew & costs fell across the whole', { x: 72, y: 720, size: 11, font });
  sheet.drawText('year, in every region we serve.', { x: 72, y: 706, size: 11, font });
  await openTool(page, 'pdf/pdf-to-html');
  await page.locator('input[type="file"]').setInputFiles({
    name: 'annual.pdf',
    mimeType: 'application/pdf',
    buffer: Buffer.from(await pdf.save()),
  });
  await page.getByRole('button', { name: 'Convert to HTML' }).click();
  const download = page.getByRole('button', { name: 'Save annual.html', exact: true });
  await expect(download).toBeVisible({ timeout: 30_000 });
  const html = (await savedFile(page, () => download.click())).bytes.toString('utf8');
  expect(html).toContain('<title>annual</title>');
  expect(html).toContain('<h1>Annual &lt;Report&gt;</h1>');
  expect(html).toContain(
    '<p>Revenue grew &amp; costs fell across the whole year, in every region we serve.</p>',
  );
  watch.assertClean();
});
