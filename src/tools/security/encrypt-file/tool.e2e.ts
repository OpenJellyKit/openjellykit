import { createDecipheriv, pbkdf2Sync } from 'node:crypto';
import { expect, openTool, savedFile, test, watchPage } from '@e2e/support';

/** Opens a .enc file with node:crypto alone, following the layout in the engine. */
function nodeDecrypt(password: string, file: Buffer): { meta: unknown; content: Buffer } {
  const header = file.subarray(0, 38);
  const iterations = header.readUInt32BE(6);
  const key = pbkdf2Sync(password, header.subarray(10, 26), iterations, 32, 'sha256');
  const prefix = header.subarray(30, 38);
  const records: Buffer[] = [];
  let offset = 38;
  while (offset < file.length) {
    const length = file.readUInt32BE(offset);
    const body = file.subarray(offset + 4, offset + 4 + length);
    offset += 4 + length;
    const iv = Buffer.concat([prefix, Buffer.alloc(4)]);
    iv.writeUInt32BE(records.length, 8);
    const decipher = createDecipheriv('aes-256-gcm', key, iv);
    const last = records.length > 0 && offset === file.length;
    decipher.setAAD(Buffer.concat([header, Buffer.from([last ? 1 : 0])]));
    decipher.setAuthTag(body.subarray(body.length - 16));
    records.push(
      Buffer.concat([decipher.update(body.subarray(0, body.length - 16)), decipher.final()]),
    );
  }
  const [meta, ...content] = records;
  return { meta: JSON.parse(String(meta)), content: Buffer.concat(content) };
}

test('encrypts a file into a .enc that an independent implementation opens', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'security/encrypt-file');
  const original = Buffer.from(Array.from({ length: 70_000 }, (_, i) => (i * 17) & 0xff));
  await page.getByRole('textbox', { name: 'Password' }).fill('blue harbor 42');
  await page.locator('input[type="file"]').setInputFiles({
    name: 'ledger.csv',
    mimeType: 'text/csv',
    buffer: original,
  });
  await page.getByRole('button', { name: 'Encrypt or decrypt' }).click();
  const saved = await savedFile(page, () =>
    page
      .getByRole('button', { name: 'Save ledger.csv.enc', exact: true })
      .click({ timeout: 30_000 }),
  );
  expect(saved.name).toBe('ledger.csv.enc');
  const opened = nodeDecrypt('blue harbor 42', saved.bytes);
  expect(opened.meta).toEqual({ kind: 'file', name: 'ledger.csv', type: 'text/csv' });
  expect(Buffer.compare(opened.content, original)).toBe(0);
  watch.assertClean();
});
