import { expect, openTool, test, watchPage } from '@e2e/support';

test('reads a pasted feed and lists its problems', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'social/rss-feed-viewer');
  const input = page.getByRole('textbox', { name: 'Feed XML' });
  await input.fill(
    '<rss version="2.0"><channel><title>Notes</title><link>https://example.com/</link>' +
      '<description>d</description><item><title>First &amp; best</title>' +
      '<guid>https://example.com/1</guid><pubDate>Tue, 03 Dec 2026 09:30:00 GMT</pubDate></item>' +
      '<item><title>Second</title><link>/two</link></item></channel></rss>',
  );
  await expect(
    page.getByText('A readable RSS 2.0 feed with 2 items and 2 warnings.'),
  ).toBeVisible();
  await expect(page.getByText('First & best').first()).toBeVisible();
  await expect(page.getByText('2026-12-03 09:30 UTC').first()).toBeVisible();
  await input.fill('<html><body/></html>');
  await expect(page.getByText(/root element is <html>/)).toBeVisible();
  watch.assertClean();
});

test('reads an opened feed file in the encoding it declares', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'social/rss-feed-viewer');
  const xml =
    '<?xml version="1.0" encoding="ISO-8859-1"?>\n<rss version="2.0"><channel>' +
    '<title>Café notes</title><link>https://example.com/</link><description>d</description>' +
    '<item><title>Crème brûlée</title><guid>https://example.com/1</guid></item>' +
    '</channel></rss>';
  await page.locator('input[type="file"]').setInputFiles({
    name: 'feed.xml',
    mimeType: 'application/rss+xml',
    buffer: Buffer.from(xml, 'latin1'),
  });
  await expect(page.getByText('A valid RSS 2.0 feed with 1 item.')).toBeVisible();
  await expect(page.getByText('Crème brûlée').first()).toBeVisible();
  await expect(page.getByText('Café notes').first()).toBeVisible();
  watch.assertClean();
});
