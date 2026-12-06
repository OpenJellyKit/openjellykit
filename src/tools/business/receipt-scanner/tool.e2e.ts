import type { Page } from '@playwright/test';
import {
  expect,
  goOffline,
  openTool,
  savedEngineFiles,
  savedFile,
  savedForOffline,
  test,
  watchPage,
} from '@e2e/support';

const ID = 'business/receipt-scanner';

/** Lines of a receipt: a description on the left, an amount right-aligned. */
type Row = [string, string?];

/**
 * Draws a receipt in the page itself, as black print on white, and hands it to
 * the tool as a PNG file. Nothing is pasted in from outside the test.
 */
async function addReceipt(page: Page, name: string, rows: Row[]): Promise<void> {
  const dataUrl = await page.evaluate((lines) => {
    const canvas = document.createElement('canvas');
    canvas.width = 900;
    canvas.height = 80 + lines.length * 70;
    const context = canvas.getContext('2d')!;
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.fillStyle = '#000000';
    context.font = '42px Arial, Helvetica, sans-serif';
    lines.forEach(([left, right], index) => {
      const y = 80 + index * 70;
      context.textAlign = 'left';
      context.fillText(left, 50, y);
      if (right) {
        context.textAlign = 'right';
        context.fillText(right, 850, y);
      }
    });
    return canvas.toDataURL('image/png');
  }, rows);
  await page.locator('input[type="file"]').setInputFiles({
    name,
    mimeType: 'image/png',
    buffer: Buffer.from(dataUrl.split(',')[1] ?? '', 'base64'),
  });
}

const field = (page: Page, label: string) => page.getByLabel(label, { exact: true });

const GROCERY: Row[] = [
  ['CORNER GROCERY'],
  ['Date: 03/14/2026'],
  ['Milk', '3.49'],
  ['Bread', '2.99'],
  ['Coffee', '12.50'],
  ['SUBTOTAL', '18.98'],
  ['TAX', '1.52'],
  ['TOTAL', '20.50'],
  ['CASH', '50.00'],
  ['CHANGE', '29.50'],
];

async function expectGrocery(page: Page): Promise<void> {
  // The first run downloads and starts the engine; give it time on a slow machine.
  await expect(field(page, 'Total')).toHaveValue('20.50', { timeout: 150_000 });
  await expect(field(page, 'Merchant')).toHaveValue('CORNER GROCERY');
  await expect(field(page, 'Date')).toHaveValue('2026-03-14');
  await expect(field(page, 'Subtotal')).toHaveValue('18.98');
  await expect(field(page, 'Tax')).toHaveValue('1.52');
  await expect(field(page, 'Payment method')).toHaveValue('Cash');
}

test('reads a drawn receipt, takes corrections and exports them as CSV', async ({ page }) => {
  test.setTimeout(240_000);
  const watch = watchPage(page);
  await openTool(page, ID);
  await addReceipt(page, 'grocery.png', GROCERY);
  await expectGrocery(page);

  // Cash tendered is the largest figure on the paper, and is not the total.
  await expect(page.getByText('Line items (3)')).toBeVisible();
  await expect(field(page, 'Item 3 amount')).toHaveValue('12.50');
  await expect(
    page.getByText('The subtotal, tax and tip add up to the total, 20.50.'),
  ).toBeVisible();
  await expect(page.getByText(/^Lines? [0-9, ]+: “TOTAL 20.50”$/)).toBeVisible();

  await field(page, 'Merchant').fill('=Corner Grocery');
  const receipts = await savedFile(page, () =>
    page.getByRole('button', { name: /^Receipts CSV/ }).click(),
  );
  expect(receipts.name).toBe('receipts.csv');
  expect(receipts.bytes.toString('utf8')).toBe(
    'Receipt,File,Merchant,Date,Currency,Subtotal,Tax,Tip,Total,Payment method\n' +
      "1,grocery.png,'=Corner Grocery,2026-03-14,,18.98,1.52,,20.50,Cash\n",
  );

  const items = await savedFile(page, () =>
    page.getByRole('button', { name: /^Line items CSV/ }).click(),
  );
  expect(items.bytes.toString('utf8')).toContain('\n1,grocery.png,Coffee,,12.50\n');
  watch.assertClean();
});

test('leaves every field empty for a picture with no receipt in it', async ({ page }) => {
  test.setTimeout(240_000);
  const watch = watchPage(page);
  await openTool(page, ID);
  await addReceipt(page, 'note.png', [['Meeting moved to Friday'], ['Bring the slides']]);
  await expect(page.getByText('This does not look like a receipt')).toBeVisible({
    timeout: 150_000,
  });
  for (const label of ['Merchant', 'Date', 'Total', 'Tax', 'Payment method']) {
    await expect(field(page, label)).toHaveValue('');
  }
  watch.assertClean();
});

test('says which way it read an ambiguous date and reads it the other way on request', async ({
  page,
}) => {
  test.setTimeout(240_000);
  const watch = watchPage(page);
  await openTool(page, ID);
  await addReceipt(page, 'cafe.png', [
    ['HARBOUR CAFE'],
    ['Date 04/03/2026'],
    ['Tea', '2.50'],
    ['TOTAL', '2.50'],
  ]);
  await expect(field(page, 'Date')).toHaveValue('2026-04-03', { timeout: 150_000 });
  await expect(
    page.getByText('Read month first, as 2026-04-03. Day first it would be 2026-03-04.'),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Read it day first' }).click();
  await expect(field(page, 'Date')).toHaveValue('2026-03-04');
  watch.assertClean();
});

// Offline needs Chromium to cut the service worker's own requests (see goOffline).
test('the engine is saved by the first run and reads a receipt offline', async ({
  page,
  browserName,
}) => {
  test.skip(browserName !== 'chromium', 'offline emulation is Chromium only');
  test.setTimeout(300_000);
  const watch = watchPage(page);
  await openTool(page, ID);
  expect(await savedForOffline(page)).toBe('engine');

  await addReceipt(page, 'online.png', GROCERY);
  await expectGrocery(page);
  await expect(page.locator('[data-offline-fact="ready"]')).toBeVisible({ timeout: 60_000 });
  await expect
    .poll(async () => (await savedEngineFiles(page, 'tesseract')).length, { timeout: 30_000 })
    .toBeGreaterThan(0);

  await goOffline(page);
  await page.reload();
  await expect(page.locator('[data-tool-ready]')).toBeAttached({ timeout: 30_000 });
  await expect(page.locator('[data-offline-strip="offline"]')).toBeVisible();

  await addReceipt(page, 'offline.png', GROCERY);
  await expectGrocery(page);
  watch.assertClean('receipt scanner, offline');
});
