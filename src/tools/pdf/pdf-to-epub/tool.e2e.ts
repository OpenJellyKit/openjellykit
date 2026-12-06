import { PDFDocument, PDFHexString, PDFName, StandardFonts, type PDFRef } from 'pdf-lib';
import { expect, openTool, savedFile, test, unzip, watchPage } from '@e2e/support';

async function bookPdf(): Promise<Buffer> {
  const pdf = await PDFDocument.create();
  pdf.setTitle('The Little Book');
  pdf.setAuthor('Ann Author');
  pdf.setLanguage('fr-FR');
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const chapters: [string, string[]][] = [
    [
      'Chapter One',
      ['It began on a quiet morning, when the', 'river was still and the town asleep.'],
    ],
    [
      'Chapter Two & More',
      ['By noon the boats were out and every', 'inter-', 'national flag was flying.'],
    ],
  ];
  chapters.forEach(([title, lines], index) => {
    const sheet = pdf.addPage([595.28, 841.89]);
    sheet.drawText(title, { x: 72, y: 760, size: 24, font });
    lines.forEach((text, i) => sheet.drawText(text, { x: 72, y: 720 - i * 14, size: 11, font }));
    sheet.drawText(String(index + 1), { x: 290, y: 40, size: 9, font });
  });
  return Buffer.from(await pdf.save());
}

test('makes an EPUB with chapters from the headings and the details from the PDF', async ({
  page,
}) => {
  const watch = watchPage(page);
  await openTool(page, 'pdf/pdf-to-epub');
  await page.locator('input[type="file"]').setInputFiles({
    name: 'little.pdf',
    mimeType: 'application/pdf',
    buffer: await bookPdf(),
  });
  const title = page.getByRole('textbox', { name: 'Title' });
  await expect(title).toHaveValue('The Little Book', { timeout: 30_000 });
  await expect(page.getByRole('textbox', { name: 'Author' })).toHaveValue('Ann Author');
  await expect(page.getByRole('textbox', { name: 'Language' })).toHaveValue('fr-FR');
  await title.fill('A <Little> Book');
  await page.getByRole('button', { name: 'Make EPUB' }).click();
  await expect(page.getByText('2 chapters, from the headings.')).toBeVisible({ timeout: 30_000 });
  const download = page.getByRole('button', { name: 'Download little.epub' });
  const { bytes } = await savedFile(page, () => download.click());
  // The first entry is the mimetype, stored.
  expect(bytes.subarray(30, 38).toString('latin1')).toBe('mimetype');
  expect(bytes.readUInt16LE(8)).toBe(0);
  const files = unzip(new Uint8Array(bytes));
  expect(files['mimetype']).toBe('application/epub+zip');
  const opf = files['OEBPS/content.opf'] ?? '';
  expect(opf).toContain('<dc:title>A &lt;Little&gt; Book</dc:title>');
  expect(opf).toContain('<dc:language>fr-FR</dc:language>');
  expect(files['OEBPS/nav.xhtml']).toContain('Chapter Two &amp; More');
  const second = files['OEBPS/chapter-002.xhtml'] ?? '';
  expect(second).toContain('<h1>Chapter Two &amp; More</h1>');
  expect(second).toContain(
    '<p>By noon the boats were out and every international flag was flying.</p>',
  );
  expect(files['OEBPS/chapter-001.xhtml']).not.toContain('<p>1</p>');
  watch.assertClean();
});

test('says in words that a PDF without text has nothing to convert', async ({ page }) => {
  const pdf = await PDFDocument.create();
  pdf.addPage([300, 300]).drawRectangle({ x: 20, y: 20, width: 100, height: 100 });
  await openTool(page, 'pdf/pdf-to-epub');
  await page.locator('input[type="file"]').setInputFiles({
    name: 'scan.pdf',
    mimeType: 'application/pdf',
    buffer: Buffer.from(await pdf.save()),
  });
  await expect(page.getByText('This PDF has no text to put in an EPUB.')).toBeVisible({
    timeout: 30_000,
  });
  await expect(page.getByRole('button', { name: 'Make EPUB' })).toHaveCount(0);
});

/** Three pages with bookmarks listed out of order, two of them on one page. */
async function bookmarkedPdf(): Promise<Buffer> {
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const sheets = [0, 1, 2].map(() => pdf.addPage([595.28, 841.89]));
  const text = (index: number, words: string, y: number) =>
    sheets[index]?.drawText(words, { x: 72, y, size: 11, font });
  text(0, 'Before any bookmark there is a preface.', 760);
  text(1, 'The first part starts at the top.', 760);
  text(1, 'The second part starts halfway down.', 500);
  text(2, 'The third part closes the book.', 760);
  const { context } = pdf;
  const root = context.nextRef();
  const marks: [string, number, number][] = [
    ['Third', 2, 800],
    ['First & <Part>', 1, 800],
    ['Second', 1, 520],
  ];
  const refs: PDFRef[] = marks.map(() => context.nextRef());
  marks.forEach(([title, index, top], i) => {
    const entry: Record<string, unknown> = {
      Title: PDFHexString.fromText(title),
      Parent: root,
      Dest: [sheets[index]?.ref, 'XYZ', null, top, null],
    };
    if (i > 0) entry.Prev = refs[i - 1];
    if (i < refs.length - 1) entry.Next = refs[i + 1];
    context.assign(refs[i] as PDFRef, context.obj(entry as never));
  });
  context.assign(
    root,
    context.obj({
      Type: 'Outlines',
      First: refs[0],
      Last: refs.at(-1),
      Count: refs.length,
    } as never),
  );
  pdf.catalog.set(PDFName.of('Outlines'), root);
  return Buffer.from(await pdf.save());
}

test('makes chapters from the bookmarks, in page order, starting where each points', async ({
  page,
}) => {
  await openTool(page, 'pdf/pdf-to-epub');
  await page.locator('input[type="file"]').setInputFiles({
    name: 'marked.pdf',
    mimeType: 'application/pdf',
    buffer: await bookmarkedPdf(),
  });
  await expect(page.getByRole('textbox', { name: 'Title' })).toHaveValue('marked', {
    timeout: 30_000,
  });
  await page.getByRole('button', { name: 'Make EPUB' }).click();
  await expect(page.getByText('4 chapters, from the bookmarks.')).toBeVisible({ timeout: 30_000 });
  const { bytes } = await savedFile(page, () =>
    page.getByRole('button', { name: 'Download marked.epub' }).click(),
  );
  const files = unzip(new Uint8Array(bytes));
  const nav = files['OEBPS/nav.xhtml'] ?? '';
  expect([...nav.matchAll(/<a href="([^"]+)">([^<]*)<\/a>/g)].map((m) => [m[1], m[2]])).toEqual([
    ['chapter-001.xhtml', 'Opening pages'],
    ['chapter-002.xhtml', 'First &amp; &lt;Part&gt;'],
    ['chapter-003.xhtml', 'Second'],
    ['chapter-004.xhtml', 'Third'],
  ]);
  expect(files['OEBPS/chapter-001.xhtml']).toContain(
    '<p>Before any bookmark there is a preface.</p>',
  );
  const first = files['OEBPS/chapter-002.xhtml'] ?? '';
  expect(first).toContain('<p>The first part starts at the top.</p>');
  expect(first).not.toContain('halfway');
  expect(files['OEBPS/chapter-003.xhtml']).toContain('<p>The second part starts halfway down.</p>');
  expect(files['OEBPS/chapter-004.xhtml']).toContain('<p>The third part closes the book.</p>');
});
