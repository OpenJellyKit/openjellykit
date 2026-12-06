import { strFromU8, unzipSync } from 'fflate';
import { degrees, PDFDocument, StandardFonts } from 'pdf-lib';
import { expect, makePng, openTool, savedFile, test, watchPage } from '@e2e/support';

test('writes an editable Word document from a PDF', async ({ page }) => {
  const watch = watchPage(page);
  const pdf = await PDFDocument.create();
  const regular = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const sheet = pdf.addPage([595.28, 841.89]);
  sheet.drawText('Field Notes', { x: 72, y: 760, size: 24, font: bold });
  const first = [
    'The survey began early in the morning, before',
    'the wind picked up over the ridge.',
  ];
  const second = ['Three nests were counted near the old wall,', 'all of them empty by noon.'];
  first.forEach((line, index) =>
    sheet.drawText(line, { x: 72, y: 720 - index * 14, size: 11, font: regular }),
  );
  second.forEach((line, index) =>
    sheet.drawText(line, { x: 72, y: 670 - index * 14, size: 11, font: regular }),
  );
  sheet.drawText('Bring gloves next time.', { x: 72, y: 620, size: 11, font: bold });

  await openTool(page, 'pdf/pdf-to-docx');
  await page.locator('input[type="file"]').setInputFiles({
    name: 'notes.pdf',
    mimeType: 'application/pdf',
    buffer: Buffer.from(await pdf.save()),
  });
  await page.getByRole('button', { name: 'Convert to Word' }).click();
  const download = page.getByRole('button', { name: 'Save notes.docx', exact: true });
  await expect(download).toBeVisible({ timeout: 60_000 });
  const saved = await savedFile(page, () => download.click());
  const files = unzipSync(new Uint8Array(saved.bytes));
  const documentXml = files['word/document.xml'];
  expect(documentXml).toBeDefined();
  const xml = strFromU8(documentXml ?? new Uint8Array());
  const heading = xml.indexOf('Field Notes');
  const one = xml.indexOf(
    'The survey began early in the morning, before the wind picked up over the ridge.',
  );
  const two = xml.indexOf('Three nests were counted near the old wall, all of them empty by noon.');
  expect(heading).toBeGreaterThan(-1);
  expect(one).toBeGreaterThan(heading);
  expect(two).toBeGreaterThan(one);
  expect(xml).toContain('w:val="Heading1"');
  // The bold font's name makes the last paragraph bold.
  expect(xml).toMatch(/<w:b\/>(?:(?!<\/w:r>)[\s\S])*Bring gloves next time\./);
  watch.assertClean();
});

test('places a picture between the paragraphs', async ({ page }) => {
  const watch = watchPage(page);
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const picture = await pdf.embedPng(makePng(64, 48));
  const sheet = pdf.addPage([595.28, 841.89]);
  sheet.drawText('Before the picture.', { x: 72, y: 760, size: 11, font });
  sheet.drawImage(picture, { x: 72, y: 500, width: 240, height: 180 });
  sheet.drawText('After the picture.', { x: 72, y: 460, size: 11, font });

  await openTool(page, 'pdf/pdf-to-docx');
  await page.locator('input[type="file"]').setInputFiles({
    name: 'picture.pdf',
    mimeType: 'application/pdf',
    buffer: Buffer.from(await pdf.save()),
  });
  await page.getByRole('button', { name: 'Convert to Word' }).click();
  const download = page.getByRole('button', { name: 'Save picture.docx', exact: true });
  await expect(download).toBeVisible({ timeout: 60_000 });
  const saved = await savedFile(page, () => download.click());
  const files = unzipSync(new Uint8Array(saved.bytes));
  const xml = strFromU8(files['word/document.xml'] ?? new Uint8Array());
  const before = xml.indexOf('Before the picture.');
  const drawing = xml.indexOf('<w:drawing>');
  const after = xml.indexOf('After the picture.');
  expect(before).toBeGreaterThan(-1);
  expect(drawing).toBeGreaterThan(before);
  expect(after).toBeGreaterThan(drawing);
  const media = Object.keys(files).filter((name) => name.startsWith('word/media/'));
  expect(media).toHaveLength(1);
  watch.assertClean();
});

test('reads a landscape page stored turned as level paragraphs', async ({ page }) => {
  const watch = watchPage(page);
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  // A portrait page shown a quarter turn round, its text drawn turned so that
  // it reads level on screen: how many landscape pages are stored.
  const sheet = pdf.addPage([595.28, 841.89]);
  sheet.setRotation(degrees(90));
  const lines = ['The wide table was printed on a page turned', 'on its side to fit every column.'];
  lines.forEach((line, index) =>
    sheet.drawText(line, { x: 100 + index * 14, y: 72, size: 11, font, rotate: degrees(90) }),
  );
  sheet.drawText('A second paragraph follows.', {
    x: 160,
    y: 72,
    size: 11,
    font,
    rotate: degrees(90),
  });

  await openTool(page, 'pdf/pdf-to-docx');
  await page.locator('input[type="file"]').setInputFiles({
    name: 'turned.pdf',
    mimeType: 'application/pdf',
    buffer: Buffer.from(await pdf.save()),
  });
  await page.getByRole('button', { name: 'Convert to Word' }).click();
  const download = page.getByRole('button', { name: 'Save turned.docx', exact: true });
  await expect(download).toBeVisible({ timeout: 60_000 });
  const saved = await savedFile(page, () => download.click());
  const files = unzipSync(new Uint8Array(saved.bytes));
  const xml = strFromU8(files['word/document.xml'] ?? new Uint8Array());
  const first = xml.indexOf(
    'The wide table was printed on a page turned on its side to fit every column.',
  );
  expect(first).toBeGreaterThan(-1);
  const second = xml.indexOf('A second paragraph follows.');
  expect(second).toBeGreaterThan(first);
  // Two paragraphs, not one run-on margin note.
  expect(xml.slice(first, second)).toContain('</w:p>');
  expect(xml).toContain('w:orient="landscape"');
  watch.assertClean();
});
