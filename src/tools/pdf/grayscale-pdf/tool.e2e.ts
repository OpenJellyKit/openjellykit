import type { Page } from '@playwright/test';
import { PDFDict, PDFDocument, PDFName, PDFRawStream, rgb } from 'pdf-lib';
import { expect, openTool, savedFile, test, watchPage } from '@e2e/support';

async function colorPdf(): Promise<Buffer> {
  const document = await PDFDocument.create();
  const page = document.addPage([200, 150]);
  page.drawRectangle({ x: 20, y: 20, width: 80, height: 60, color: rgb(1, 0, 0) });
  page.drawRectangle({ x: 110, y: 20, width: 70, height: 60, color: rgb(0, 0, 1) });
  return Buffer.from(await document.save());
}

async function upload(page: Page) {
  await page
    .locator('input[type="file"]')
    .setInputFiles({ name: 'chart.pdf', mimeType: 'application/pdf', buffer: await colorPdf() });
  await page.getByRole('button', { name: 'Make grayscale' }).click();
  const download = page.getByRole('button', { name: 'Save chart-grayscale.pdf', exact: true });
  await expect(download).toBeVisible({ timeout: 30_000 });
  return PDFDocument.load((await savedFile(page, () => download.click())).bytes);
}

test('keeps the page and lays a Saturation layer over it by default', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'pdf/grayscale-pdf');
  const document = await upload(page);
  const states = document.getPage(0).node.Resources()?.lookup(PDFName.of('ExtGState'), PDFDict);
  const modes = (states?.values() ?? []).map((value) =>
    String(document.context.lookup(value, PDFDict).get(PDFName.of('BM'))),
  );
  expect(modes).toEqual(['/Saturation']);
  watch.assertClean();
});

test('redraws pages as true gray images when asked', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'pdf/grayscale-pdf');
  await page.getByText('Redraw as images', { exact: true }).click();
  await page.getByRole('combobox', { name: 'Resolution' }).selectOption('100');
  const document = await upload(page);
  const images = document.context
    .enumerateIndirectObjects()
    .map(([, object]) => object)
    .filter(
      (object): object is PDFRawStream =>
        object instanceof PDFRawStream &&
        object.dict.get(PDFName.of('Subtype')) === PDFName.of('Image'),
    );
  expect(images).toHaveLength(1);
  expect(String(images[0]!.dict.get(PDFName.of('ColorSpace')))).toBe('/DeviceGray');
  expect(document.getPage(0).getWidth()).toBe(200);
  watch.assertClean();
});
