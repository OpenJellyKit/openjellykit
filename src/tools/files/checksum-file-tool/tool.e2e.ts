import { createHash } from 'node:crypto';
import { expect, openTool, savedFile, test, watchPage } from '@e2e/support';

const text = (name: string, content: string) => ({
  name,
  mimeType: 'text/plain',
  buffer: Buffer.from(content),
});
const sha256 = (content: string) => createHash('sha256').update(content).digest('hex');
const md5 = (content: string) => createHash('md5').update(content).digest('hex');

test('creates a SHA256SUMS list that matches node:crypto', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'files/checksum-file-tool');
  await page
    .locator('input[type=file]')
    .first()
    .setInputFiles([text('notes.txt', 'first file'), text('Café menu 🌍.txt', 'second file')]);
  await page.getByRole('button', { name: 'Create checksum list' }).click();
  await expect(page.getByText('SHA-256 checksums for 2 files (21 B).')).toBeVisible();
  const saved = await savedFile(page, () =>
    page.getByRole('button', { name: 'Download SHA256SUMS' }).click(),
  );
  expect(saved.name).toBe('SHA256SUMS');
  expect(saved.bytes.toString('utf8')).toBe(
    `${sha256('first file')}  notes.txt\n${sha256('second file')}  Café menu 🌍.txt\n`,
  );
  watch.assertClean();
});

test('checks files against a list and says what changed, in words', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'files/checksum-file-tool');
  // The radio is visually hidden inside its label: a tap on the label is what a person does.
  await page.getByText('Check against a list', { exact: true }).click();
  await expect(page.getByRole('radio', { name: 'Check against a list' })).toBeChecked();
  const list = [
    `${md5('kept as it was')}  same.txt`,
    `${md5('the original text')} *edited.txt`,
    `${md5('never added')}  absent.txt`,
  ].join('\r\n');
  // The list arrives with the files and is taken as the list.
  await page
    .locator('input[type=file]')
    .first()
    .setInputFiles([
      text('MD5SUMS', list),
      text('same.txt', 'kept as it was'),
      text('edited.txt', 'edited since'),
      text('stray.txt', 'not in the list'),
    ]);
  await expect(page.getByText('Opened from MD5SUMS.')).toBeVisible();
  await page.getByRole('button', { name: 'Check files', exact: true }).click();
  await expect(page.getByText('1 of 3 listed files have changed.')).toBeVisible();
  const table = page.getByRole('table');
  await expect(table.getByRole('row', { name: /Changed edited\.txt/ })).toBeVisible();
  await expect(table.getByRole('row', { name: /Missing from batch absent\.txt/ })).toBeVisible();
  await expect(table.getByRole('row', { name: /Not in the list stray\.txt/ })).toBeVisible();
  await expect(table.getByRole('row', { name: /Matches same\.txt/ })).toBeVisible();
  const report = await savedFile(page, () =>
    page.getByRole('button', { name: 'Download report' }).click(),
  );
  expect(report.bytes.toString('utf8')).toContain('edited.txt: FAILED');
  watch.assertClean();
});

test('explains a list it cannot read', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'files/checksum-file-tool');
  // And by keyboard: arrow keys move through the choices.
  await page.getByRole('radio', { name: 'Create a list' }).focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.getByRole('radio', { name: 'Check against a list' })).toBeChecked();
  await page.getByRole('textbox', { name: 'Checksum list' }).fill('this is not a checksum list');
  await page
    .locator('input[type=file]')
    .first()
    .setInputFiles([text('a.txt', 'a')]);
  await page.getByRole('button', { name: 'Check files', exact: true }).click();
  await expect(page.getByText('No checksum lines were found in that list.')).toBeVisible();
  watch.assertClean();
});
