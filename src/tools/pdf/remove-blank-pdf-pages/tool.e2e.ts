import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import { cells, make, openWithPdfs } from '@e2e/page-grid';
import { expect, savedFile, test, watchPage } from '@e2e/support';

const TOOL = 'pdf/remove-blank-pdf-pages';

/** Three pages, 300, 310 and 320 points wide, with text on the first and last only. */
async function threePages(): Promise<Buffer> {
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  for (const [index, words] of ['First page of the report', '', 'Last page, signed'].entries()) {
    const page = pdf.addPage([300 + index * 10, 420]);
    if (!words) continue;
    page.drawText(words, { x: 30, y: 360, size: 18, font, color: rgb(0, 0, 0) });
    for (let line = 0; line < 12; line += 1) {
      page.drawText('Lorem ipsum dolor sit amet, consectetur.', {
        x: 30,
        y: 320 - line * 20,
        size: 11,
        font,
      });
    }
  }
  return Buffer.from(await pdf.save());
}

test('finds the empty middle page, lets it be reviewed, and saves the rest', async ({ page }) => {
  const watch = watchPage(page);
  await openWithPdfs(page, TOOL, [{ name: 'three.pdf', buffer: await threePages() }], 3);

  await expect(page.getByText('1 page of 3 marked as blank.', { exact: false })).toBeVisible({
    timeout: 30_000,
  });
  // The pick is struck through in the grid and listed with its ink figure.
  await expect(cells(page).nth(1)).toHaveAttribute('data-removed', 'true');
  await expect(cells(page).nth(0)).not.toHaveAttribute('data-removed', 'true');
  const pick = page.getByRole('switch', { name: 'Remove page 2, ink 0 %' });
  await expect(pick).toBeChecked();

  // Review by keyboard: keep it, then mark it again.
  await pick.focus();
  await page.keyboard.press('Space');
  await expect(pick).not.toBeChecked();
  await expect(page.getByText('Every page is kept.', { exact: false })).toBeVisible();
  await expect(cells(page).nth(1)).not.toHaveAttribute('data-removed', 'true');
  await page.keyboard.press('Space');
  await expect(pick).toBeChecked();
  await expect(page.getByText('Removes 1 page of 3: 2.')).toBeVisible();

  const download = await make(
    page,
    'Save without the marked pages',
    'three-blank-pages-removed.pdf',
  );
  const saved = await savedFile(page, () => download.click());
  const pdf = await PDFDocument.load(saved.bytes);
  expect(pdf.getPageCount()).toBe(2);
  expect(pdf.getPages().map((each) => each.getWidth())).toEqual([300, 320]);
  watch.assertClean();
});
