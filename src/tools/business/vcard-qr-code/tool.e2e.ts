import { expect, openTool, otherWayToSave, savedFile, test, watchPage } from '@e2e/support';

test('downloads the sample contact as a .vcf file', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'business/vcard-qr-code');
  await page.getByRole('textbox', { name: 'First name' }).fill('Zoë');
  const file = await savedFile(page, async () =>
    (await otherWayToSave(page, 'Download .vcf contact file')).click(),
  );
  const text = file.bytes.toString('utf8');
  expect(text.startsWith('BEGIN:VCARD\r\nVERSION:3.0\r\n')).toBe(true);
  expect(text).toContain('FN:Zoë Rivera\r\n');
  watch.assertClean();
});
