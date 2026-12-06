import { createCipheriv, pbkdf2Sync } from 'node:crypto';
import { expect, openTool, savedFile, test, watchPage } from '@e2e/support';

/** Writes a .enc file with node:crypto alone, following the layout in the engine. */
function nodeEncrypt(password: string, meta: object, content: Buffer): Buffer {
  const salt = Buffer.alloc(16, 1);
  const prefix = Buffer.alloc(8, 2);
  const key = pbkdf2Sync(password, salt, 10_000, 32, 'sha256');
  const header = Buffer.alloc(38);
  header.set([0x89, 0x45, 0x4e, 0x43], 0);
  header[4] = 1;
  header[5] = 1;
  header.writeUInt32BE(10_000, 6);
  header.set(salt, 10);
  header.writeUInt32BE(4096, 26);
  header.set(prefix, 30);
  const out: Buffer[] = [header];
  const pieces: Buffer[] = [Buffer.from(JSON.stringify(meta))];
  for (let offset = 0; offset < content.length || pieces.length === 1; offset += 4096) {
    pieces.push(content.subarray(offset, offset + 4096));
  }
  pieces.forEach((plain, index) => {
    const iv = Buffer.concat([prefix, Buffer.alloc(4)]);
    iv.writeUInt32BE(index, 8);
    const cipher = createCipheriv('aes-256-gcm', key, iv);
    cipher.setAAD(Buffer.concat([header, Buffer.from([index === pieces.length - 1 ? 1 : 0])]));
    const body = Buffer.concat([cipher.update(plain), cipher.final(), cipher.getAuthTag()]);
    const length = Buffer.alloc(4);
    length.writeUInt32BE(body.length);
    out.push(length, body);
  });
  return Buffer.concat(out);
}

test('restores the original file, name included, from a .enc', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'security/decrypt-file');
  await expect(page.getByRole('radio', { name: 'Decrypt' })).toBeChecked();
  const original = Buffer.from('date,amount\n2026-12-01,42.50\n'.repeat(400));
  const enc = nodeEncrypt(
    'pässword',
    { kind: 'file', name: 'q4 report.csv', type: 'text/csv' },
    original,
  );
  await page.getByRole('textbox', { name: 'Password' }).fill('pässword');
  await page.locator('input[type="file"]').setInputFiles({
    name: 'q4 report.csv.enc',
    mimeType: '',
    buffer: enc,
  });
  await page.getByRole('button', { name: 'Encrypt or decrypt' }).click();
  const saved = await savedFile(page, () =>
    page
      .getByRole('button', { name: 'Save q4 report.csv', exact: true })
      .click({ timeout: 30_000 }),
  );
  expect(saved.name).toBe('q4 report.csv');
  expect(Buffer.compare(saved.bytes, original)).toBe(0);
  watch.assertClean();
});

test('says so when the password is wrong', async ({ page }) => {
  await openTool(page, 'security/decrypt-file');
  const enc = nodeEncrypt(
    'right',
    { kind: 'file', name: 'a.txt', type: 'text/plain' },
    Buffer.from('x'),
  );
  await page.getByRole('textbox', { name: 'Password' }).fill('wrong');
  await page.locator('input[type="file"]').setInputFiles({
    name: 'a.txt.enc',
    mimeType: '',
    buffer: enc,
  });
  await page.getByRole('button', { name: 'Encrypt or decrypt' }).click();
  await expect(
    page.getByText('The password is wrong, or the encrypted data has been changed.'),
  ).toBeVisible({ timeout: 15_000 });
});
