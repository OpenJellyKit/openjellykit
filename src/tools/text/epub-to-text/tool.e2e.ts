import { expect, makeZip, openTool, savedFile, test, watchPage } from '@e2e/support';

const BOOK = makeZip({
  mimetype: 'application/epub+zip',
  'META-INF/container.xml':
    '<container><rootfiles><rootfile full-path="OPS/book.opf" media-type="application/oebps-package+xml"/></rootfiles></container>',
  'OPS/book.opf':
    '<package><metadata><dc:title>Tide Tables</dc:title><dc:creator>Noor Haddad</dc:creator></metadata>' +
    '<manifest><item id="a" href="one.xhtml" media-type="application/xhtml+xml"/></manifest>' +
    '<spine><itemref idref="a"/></spine></package>',
  'OPS/one.xhtml':
    '<html><head><title>One</title></head><body><h1>High Water</h1><p>The sea came <em>early</em> that year.</p></body></html>',
});

test('extracts the text of a book into a file', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'text/epub-to-text');
  await page
    .locator('input[type="file"]')
    .setInputFiles({ name: 'tides.epub', mimeType: 'application/epub+zip', buffer: BOOK });
  await page.getByRole('button', { name: 'Extract text', exact: true }).click();
  const saved = await savedFile(page, () =>
    page.getByRole('button', { name: 'Save tides.txt', exact: true }).click(),
  );
  expect(saved.name).toBe('tides.txt');
  expect(saved.bytes.toString('utf8')).toBe(
    'Tide Tables\n\nby Noor Haddad\n\n\nHigh Water\n\nThe sea came early that year.\n',
  );
  watch.assertClean();
});

test('says so when the file is not an EPUB', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'text/epub-to-text');
  await page.locator('input[type="file"]').setInputFiles({
    name: 'notes.epub',
    mimeType: 'application/epub+zip',
    buffer: makeZip({ 'notes.txt': 'not a book' }),
  });
  await page.getByRole('button', { name: 'Extract text', exact: true }).click();
  await expect(page.getByText('This is not an EPUB book.')).toBeVisible();
  watch.assertClean();
});
