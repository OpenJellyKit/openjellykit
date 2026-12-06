import { firefox } from '@playwright/test';
import {
  activate,
  canEncode,
  expect,
  makePng,
  openTool,
  otherWayToSave,
  test,
  watchPage,
} from '@e2e/support';

type CopyRecord = { inClick: boolean; calls: boolean[]; types: string[] };

test('copies the image from within the click, as Safari requires', async ({ page }) => {
  const watch = watchPage(page);
  // Playwright cannot let WebKit or Firefox write to the real clipboard, so a stand-in records
  // what the page hands it, and whether it did so while the click was still being handled.
  await page.addInitScript(() => {
    const record: CopyRecord = { inClick: false, calls: [], types: [] };
    (window as unknown as { copyRecord: CopyRecord }).copyRecord = record;
    const during = () => {
      record.inClick = true;
      setTimeout(() => (record.inClick = false), 0);
    };
    addEventListener('click', during, true);
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: {
        writeText: async () => undefined,
        write: async (items: ClipboardItem[]) => {
          record.calls.push(record.inClick);
          for (const item of items) {
            for (const type of item.types) record.types.push((await item.getType(type)).type);
          }
        },
      },
    });
  });
  await openTool(page, 'social/social-image-resizer');
  await page
    .locator('input[type="file"]')
    .setInputFiles({ name: 'photo.png', mimeType: 'image/png', buffer: makePng(640, 360) });
  await expect(page.getByText('640 × 360 px')).toBeVisible();
  await activate(page.getByRole('button', { name: 'Copy image' }));
  await expect(page.getByText('Image copied to clipboard')).toBeVisible();
  const record = await page.evaluate(
    () => (window as unknown as { copyRecord: CopyRecord }).copyRecord,
  );
  expect(record.calls).toEqual([true]);
  expect(record.types).toEqual(['image/png']);
  watch.assertClean();
});

test('offers WebP only where this browser writes it, and names it WebP', async ({ page }) => {
  await openTool(page, 'social/social-image-resizer');
  await page
    .locator('input[type="file"]')
    .setInputFiles({ name: 'photo.png', mimeType: 'image/png', buffer: makePng(640, 360) });
  // Save is the PNG, which every browser writes; the other formats are under the caret beside it.
  await expect(page.getByRole('button', { name: /^Save .+\.png/ })).toBeVisible();
  await expect(await otherWayToSave(page, 'Save as JPG')).toHaveCount(1);
  await expect(page.getByRole('menuitem', { name: 'Save as WebP', exact: true })).toHaveCount(
    (await canEncode(page, 'image/webp')) ? 1 : 0,
  );
  await expect(page.getByRole('menuitem', { name: 'Save as WEBP', exact: true })).toHaveCount(0);
});

test('says fingerprinting protection is why an image cannot be copied or saved', async ({
  browserName,
}) => {
  test.skip(browserName !== 'firefox', 'resistFingerprinting is a Firefox preference');
  // Tor Browser, Mullvad Browser and LibreWolf turn this on: canvas reads come back as noise.
  const browser = await firefox.launch({
    firefoxUserPrefs: { 'privacy.resistFingerprinting': true },
  });
  try {
    const context = await browser.newContext({ baseURL: test.info().project.use.baseURL });
    const page = await context.newPage();
    await openTool(page, 'social/social-image-resizer');
    await page
      .locator('input[type="file"]')
      .setInputFiles({ name: 'photo.png', mimeType: 'image/png', buffer: makePng(640, 360) });
    const reason = page.getByText("This browser's fingerprinting protection is changing", {
      exact: false,
    });
    await page.getByRole('button', { name: 'Copy image' }).click();
    await expect(reason).toBeVisible();
    await expect(page.getByText('Image copied to clipboard')).toHaveCount(0);
    // Save gives the same reason, and saves nothing.
    await expect(reason).toHaveCount(0, { timeout: 15_000 });
    await page.getByRole('button', { name: /^Save .+\.png/ }).click();
    await expect(reason).toBeVisible();
  } finally {
    await browser.close();
  }
});
