import { strFromU8, unzipSync } from 'fflate';
import { expect, makePdf, openTool, savedFile, test } from '@e2e/support';

test('makes a presentation with one picture slide per page', async ({ page }) => {
  await openTool(page, 'pdf/pdf-to-pptx');
  // Three pages 100, 110 and 120 points wide, all 200 tall.
  await page
    .locator('input[type="file"]')
    .setInputFiles([
      { name: 'deck.pdf', mimeType: 'application/pdf', buffer: await makePdf(3, 100) },
    ]);
  await expect(page.getByText('deck.pdf')).toBeVisible();
  await page.getByRole('button', { name: 'Make presentation' }).click();
  const download = page.getByRole('button', { name: 'Download .pptx' });
  await expect(download).toBeVisible({ timeout: 60_000 });
  await expect(
    page.getByText('2 pages of another size or orientation were fitted and centred.'),
  ).toBeVisible();

  const saved = await savedFile(page, () => download.click());
  expect(saved.name).toBe('deck.pptx');
  const files = unzipSync(new Uint8Array(saved.bytes));
  const names = Object.keys(files);
  expect(names[0]).toBe('[Content_Types].xml');
  expect(names.filter((name) => /^ppt\/slides\/slide\d+\.xml$/.test(name)).sort()).toEqual([
    'ppt/slides/slide1.xml',
    'ppt/slides/slide2.xml',
    'ppt/slides/slide3.xml',
  ]);
  expect(names.filter((name) => name.startsWith('ppt/media/')).sort()).toEqual([
    'ppt/media/page1.jpg',
    'ppt/media/page2.jpg',
    'ppt/media/page3.jpg',
  ]);
  // The slide is the first page's size: 100 × 200 points, 12,700 EMU each.
  const presentation = strFromU8(files['ppt/presentation.xml']!);
  expect(presentation).toContain('<p:sldSz cx="1270000" cy="2540000"/>');
  const slide = strFromU8(files['ppt/slides/slide2.xml']!);
  expect(slide).toContain('descr="Page 2 of deck.pdf"');
  // Every picture is a JPEG drawn at 150 DPI: the first page is 208 × 416 pixels.
  const first = files['ppt/media/page1.jpg']!;
  expect([first[0], first[1]]).toEqual([0xff, 0xd8]);
});
