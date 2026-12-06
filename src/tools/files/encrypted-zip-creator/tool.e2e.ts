import { BlobReader, Uint8ArrayWriter, ZipReader } from '@zip.js/zip.js/index-native.js';
import { expect, openTool, savedFile, test, watchPage } from '@e2e/support';

const PASSWORD = 'lantern orchard 7 maple';
const files = [
  {
    name: 'ledger.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from('date,amount\n2026-01-05,12.50\n'.repeat(50)),
  },
  {
    name: 'Ünïcödé 東京.txt',
    mimeType: 'text/plain',
    buffer: Buffer.from('named in three scripts'),
  },
  { name: 'empty.txt', mimeType: 'text/plain', buffer: Buffer.alloc(0) },
];

async function entriesOf(bytes: Buffer, password?: string) {
  const reader = new ZipReader(new BlobReader(new Blob([new Uint8Array(bytes)])));
  const entries = await reader.getEntries();
  const out = [];
  for (const entry of entries) {
    out.push({
      name: entry.filename,
      encrypted: entry.encrypted,
      data:
        password && !entry.directory
          ? Buffer.from(await entry.getData(new Uint8ArrayWriter(), { password }))
          : null,
    });
  }
  await reader.close();
  return out;
}

test('makes an AES-256 ZIP that opens with the password and not without', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'files/encrypted-zip-creator');
  await page.getByRole('textbox', { name: 'Password' }).fill(PASSWORD);
  await page.locator('input[type="file"]').setInputFiles(files);
  await page.getByRole('button', { name: 'Create encrypted ZIP' }).click();
  const saved = await savedFile(page, () =>
    page.getByRole('button', { name: 'Download protected.zip' }).click({ timeout: 30_000 }),
  );
  expect(saved.name).toBe('protected.zip');
  const opened = await entriesOf(saved.bytes, PASSWORD);
  expect(opened.map((entry) => [entry.name, entry.encrypted])).toEqual(
    files.map((file) => [file.name, true]),
  );
  opened.forEach((entry, index) => expect(entry.data?.equals(files[index]!.buffer)).toBe(true));
  await expect(entriesOf(saved.bytes, 'not the password at all')).rejects.toThrow(/password/i);
  // The password never reaches the address.
  expect(page.url()).not.toContain('lantern');
  watch.assertClean();
});

test('hides the file names when asked', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'files/encrypted-zip-creator');
  await page.getByRole('textbox', { name: 'Password' }).fill(PASSWORD);
  await page.getByRole('switch', { name: 'Hide file names' }).click();
  await page.locator('input[type="file"]').setInputFiles(files);
  await page.getByRole('button', { name: 'Create encrypted ZIP' }).click();
  const saved = await savedFile(page, () =>
    page.getByRole('button', { name: 'Download protected.zip' }).click({ timeout: 30_000 }),
  );
  expect(saved.bytes.includes(Buffer.from('ledger.csv'))).toBe(false);
  const [outer] = await entriesOf(saved.bytes, PASSWORD);
  expect(outer?.name).toBe('contents.zip');
  const inner = await entriesOf(outer!.data!);
  expect(inner.map((entry) => entry.name)).toEqual(files.map((file) => file.name));
  watch.assertClean();
});

test('refuses a short password in words', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'files/encrypted-zip-creator');
  await page.getByRole('textbox', { name: 'Password' }).fill('short');
  await page.locator('input[type="file"]').setInputFiles(files.slice(0, 1));
  await page.getByRole('button', { name: 'Create encrypted ZIP' }).click();
  await expect(
    page
      .getByText('Use a password of at least 8 characters. A short one can be guessed quickly.')
      .first(),
  ).toBeVisible();
  watch.assertClean();
});
