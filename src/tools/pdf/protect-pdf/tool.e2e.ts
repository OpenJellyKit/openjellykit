import type { Page } from '@playwright/test';
import { PDFDocument } from 'pdf-lib';
import {
  expect,
  goOffline,
  makePdf,
  openTool,
  savedEngineFiles,
  savedFile,
  savedForOffline,
  test,
  watchPage,
} from '@e2e/support';

async function addFile(page: Page, name: string, buffer: Buffer) {
  await page.locator('input[type="file"]').setInputFiles({
    name,
    mimeType: 'application/pdf',
    buffer,
  });
}

const password = (page: Page, label: string) => page.getByLabel(label, { exact: true });

async function download(page: Page) {
  const button = page.getByRole('button', { name: 'Download', exact: true });
  await expect(button).toBeVisible({ timeout: 60_000 });
  return savedFile(page, () => button.click());
}

async function protect(page: Page, name: string, secret: string) {
  await addFile(page, name, await makePdf(2));
  await expect(page.getByText('None: it opens without a password')).toBeVisible({
    timeout: 60_000,
  });
  await password(page, 'Open password').fill(secret);
  await password(page, 'Type it again').fill(secret);
  await page.getByRole('button', { name: 'Add password' }).click();
  return download(page);
}

test('adds a password, then removes it again, refusing a wrong one', async ({ page }) => {
  test.setTimeout(180_000);
  const watch = watchPage(page);
  await openTool(page, 'pdf/protect-pdf');

  const secret = 'Пароль 🔑 ñandú';
  const locked = await protect(page, 'minutes.pdf', secret);
  expect(locked.name).toBe('minutes-protected.pdf');
  await expect(PDFDocument.load(locked.bytes)).rejects.toThrow(/encrypted/i);
  await expect(page.getByText('cleared from this page')).toBeVisible();
  await expect(password(page, 'Open password')).toHaveValue('');

  await addFile(page, locked.name, locked.bytes);
  await expect(page.getByText('It needs a password to open.')).toBeVisible({ timeout: 60_000 });
  await expect(page.getByText('This PDF already has a password.')).toBeVisible();

  await page.getByRole('combobox', { name: 'What to do' }).selectOption('unlock');
  await password(page, 'Password').fill('not it');
  await page.getByRole('button', { name: 'Remove password' }).click();
  await expect(page.getByText('That password does not open this PDF.')).toBeVisible({
    timeout: 60_000,
  });

  await password(page, 'Password').fill(secret);
  await page.getByRole('button', { name: 'Remove password' }).click();
  const unlocked = await download(page);
  expect(unlocked.name).toBe('minutes-unlocked.pdf');
  expect((await PDFDocument.load(unlocked.bytes)).getPageCount()).toBe(2);
  watch.assertClean();
});

test('asks for matching passwords before it starts', async ({ page }) => {
  test.setTimeout(120_000);
  const watch = watchPage(page);
  await openTool(page, 'pdf/protect-pdf');
  await addFile(page, 'plan.pdf', await makePdf(1));
  await expect(page.getByText('None: it opens without a password')).toBeVisible({
    timeout: 60_000,
  });
  await page.getByRole('button', { name: 'Add password' }).click();
  await expect(page.getByText('Enter a password.')).toBeVisible();
  await password(page, 'Open password').fill('short');
  await expect(page.getByText(/^Weak: 5 characters/)).toBeVisible();
  await password(page, 'Type it again').fill('shorts');
  await expect(page.getByText('The two passwords are not the same.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Download', exact: true })).toHaveCount(0);
  watch.assertClean();
});

// Offline needs Chromium to cut the service worker's own requests (see goOffline).
test('the engine is saved by the first run and protects a file offline', async ({
  page,
  browserName,
}) => {
  test.skip(browserName !== 'chromium', 'offline emulation is Chromium only');
  test.setTimeout(240_000);
  const watch = watchPage(page);
  await openTool(page, 'pdf/protect-pdf');
  expect(await savedForOffline(page)).toBe('engine');

  await protect(page, 'first.pdf', 'first secret');
  await expect
    .poll(() => savedEngineFiles(page, 'qpdf'), { timeout: 30_000 })
    .toEqual(['/vendor/qpdf/qpdf.js', '/vendor/qpdf/qpdf.wasm']);

  await goOffline(page);
  await page.reload();
  await expect(page.locator('[data-tool-ready]')).toBeAttached({ timeout: 30_000 });
  await expect(page.locator('[data-offline-strip="offline"]')).toBeVisible();

  const second = await protect(page, 'second.pdf', 'second secret');
  expect(second.name).toBe('second-protected.pdf');
  await expect(PDFDocument.load(second.bytes)).rejects.toThrow(/encrypted/i);
  watch.assertClean('protect pdf, offline');
});
