import { createHash } from 'node:crypto';
import { expect, openTool, test, watchPage } from '@e2e/support';

test('shows the info hash and magnet link of a torrent', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'files/torrent-file-inspector');
  const info = Buffer.concat([
    Buffer.from('d6:lengthi12345e4:name9:notes.txt12:piece lengthi16384e6:pieces20:'),
    Buffer.alloc(20),
    Buffer.from('e'),
  ]);
  const torrent = Buffer.concat([
    Buffer.from('d8:announce30:udp://tracker.example:1337/ann4:info'),
    info,
    Buffer.from('e'),
  ]);
  const hash = createHash('sha1').update(info).digest('hex');
  await page.locator('input[type="file"]').setInputFiles({
    name: 'notes.torrent',
    mimeType: 'application/x-bittorrent',
    buffer: torrent,
  });
  await expect(page.getByText('“notes.txt”: 1 file, 12.1 KB in all.')).toBeVisible();
  await expect(page.getByText(hash).first()).toBeVisible();
  await expect(
    page.getByText(`magnet:?xt=urn:btih:${hash}&dn=notes.txt`, { exact: false }),
  ).toBeVisible();
  watch.assertClean();
});
