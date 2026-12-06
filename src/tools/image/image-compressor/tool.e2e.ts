import { firefox, type Page } from '@playwright/test';
import {
  activate,
  canEncode,
  expect,
  makePng,
  openTool,
  pngSize,
  savedFile,
  test,
  watchPage,
} from '@e2e/support';

const alert = (page: Page) => page.getByRole('main').getByRole('alert');

test('refuses to save noise when fingerprinting protection alters the canvas', async ({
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
    await openTool(page, 'image/image-compressor');
    await page.locator('input[type="file"]').setInputFiles({
      name: 'photo.png',
      mimeType: 'image/png',
      buffer: makePng(400, 300),
    });
    await page.getByLabel('Save as').selectOption('png');
    await page.getByRole('button', { name: 'Compress images' }).click();
    await expect(alert(page)).toContainText(
      "This browser's fingerprinting protection is changing the picture's pixels",
    );
    await expect(page.getByRole('button', { name: /^Save photo/ })).toHaveCount(0);
  } finally {
    await browser.close();
  }
});

test('offers only the formats this browser writes, and the first run saves', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'image/image-compressor');
  const webp = await canEncode(page, 'image/webp');
  await page
    .locator('input[type="file"]')
    .setInputFiles({ name: 'photo.png', mimeType: 'image/png', buffer: makePng(320, 240) });
  await expect(page.getByText('320 × 240 px')).toBeVisible();
  // Safari's engine cannot write WebP: it is not offered, and the page says so before any work.
  const saveAs = page.getByLabel('Save as');
  await expect(saveAs).toHaveValue('same');
  await expect(saveAs.locator('option[value="webp"]')).toHaveCount(webp ? 1 : 0);
  await expect(
    page.getByText('This browser cannot save WebP images, so that format is not offered here.'),
  ).toHaveCount(webp ? 0 : 1);
  await saveAs.selectOption(webp ? 'webp' : 'jpeg');
  await activate(page.getByRole('button', { name: 'Compress images' }));
  const name = webp ? 'photo.webp' : 'photo.jpg';
  const saved = await savedFile(page, () =>
    activate(page.getByRole('button', { name: `Save ${name}`, exact: true })),
  );
  expect(saved.name).toBe(name);
  if (webp) expect(saved.bytes.subarray(8, 12).toString('latin1')).toBe('WEBP');
  else expect(saved.bytes.subarray(0, 3).toString('hex')).toBe('ffd8ff');
  watch.assertClean();
});

test('a WebP preset says which format it uses where WebP cannot be written', async ({ page }) => {
  await openTool(page, 'image/web-image-optimizer');
  test.skip(await canEncode(page, 'image/webp'), 'this browser writes WebP');
  await expect(
    page.getByText('This browser cannot save WebP images, so JPEG is selected instead.'),
  ).toBeVisible();
  await expect(page.getByLabel('Save as')).toHaveValue('jpeg');
});

test('a photo this device opens at a reduced size is never saved smaller unannounced', async ({
  page,
}) => {
  // What Chrome on Android does with a very large photo: it decodes it at a reduced scale.
  await page.addInitScript(() => {
    const original = window.createImageBitmap.bind(window) as (
      ...args: unknown[]
    ) => Promise<ImageBitmap>;
    const shrinking = async (...args: unknown[]) => {
      const bitmap = await original(...args);
      if (!(args[0] instanceof Blob) || bitmap.width < 1000) return bitmap;
      const canvas = document.createElement('canvas');
      canvas.width = Math.round((bitmap.width * 5) / 8);
      canvas.height = Math.round((bitmap.height * 5) / 8);
      canvas.getContext('2d')?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      bitmap.close();
      return original(canvas);
    };
    window.createImageBitmap = shrinking as typeof window.createImageBitmap;
  });
  await openTool(page, 'image/image-compressor');
  await page
    .locator('input[type="file"]')
    .setInputFiles({ name: 'big.png', mimeType: 'image/png', buffer: makePng(1600, 1200) });
  await expect(
    page.getByText('1600 × 1200 px; this device can open it only at 1000 × 750 px'),
  ).toBeVisible();
  await page.getByLabel('Save as').selectOption('png');

  // Keeping the original size cannot be done here: it says so, and saves nothing.
  await activate(page.getByRole('button', { name: 'Compress images' }));
  await expect(alert(page)).toContainText(
    'This device can open this 1,600 × 1,200 pixel picture only at 1,000 × 750',
  );
  await expect(alert(page)).toContainText('choose a result of at most 1,000 × 750 pixels');
  await expect(page.getByRole('button', { name: 'Save big-min.png', exact: true })).toHaveCount(0);

  // A size this device can make is made at exactly that size. Run from the keyboard this time.
  await page.getByRole('textbox', { name: 'Longest side at most' }).fill('1000');
  await page.getByRole('button', { name: 'Compress images' }).press('Enter');
  const saved = await savedFile(page, () =>
    page.getByRole('button', { name: 'Save big-min.png', exact: true }).click(),
  );
  expect(pngSize(saved.bytes)).toEqual({ width: 1000, height: 750 });
});

/** A photo-like JPEG (smooth gradients and some texture), written by the browser's own encoder. */
async function makePhoto(page: Page, width: number, height: number): Promise<Buffer> {
  const dataUrl = await page.evaluate(
    ({ w, h }) => {
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const context = canvas.getContext('2d')!;
      const sky = context.createLinearGradient(0, 0, 0, h);
      sky.addColorStop(0, '#5fa8d3');
      sky.addColorStop(1, '#f6bd60');
      context.fillStyle = sky;
      context.fillRect(0, 0, w, h);
      for (let index = 0; index < 60; index += 1) {
        context.fillStyle = `hsl(${(index * 37) % 360} 45% 50% / 0.35)`;
        context.beginPath();
        context.arc((index * 97) % w, (index * 53) % h, 12 + (index % 7) * 6, 0, Math.PI * 2);
        context.fill();
      }
      return canvas.toDataURL('image/jpeg', 0.95);
    },
    { w: width, h: height },
  );
  return Buffer.from(dataUrl.split(',')[1] ?? '', 'base64');
}

test('gives a JPEG back for a JPEG by default, and WebP is one choice away', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'image/image-compressor');
  const saveAs = page.getByLabel('Save as');
  await expect(saveAs).toHaveValue('same');
  await expect(saveAs.locator('option[value="webp"]')).toHaveText('WebP (usually smallest)');

  await page.locator('input[type="file"]').setInputFiles({
    name: 'a.jpg',
    mimeType: 'image/jpeg',
    buffer: await makePhoto(page, 640, 480),
  });
  await expect(page.getByText('640 × 480 px', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Compress images' }).click();
  const jpg = await savedFile(page, () =>
    page.getByRole('button', { name: 'Save a-min.jpg', exact: true }).click(),
  );
  expect(jpg.name).toBe('a-min.jpg');
  expect(jpg.bytes.subarray(0, 3).toString('hex')).toBe('ffd8ff');

  await saveAs.selectOption('webp');
  await page.getByRole('button', { name: 'Compress images' }).click();
  if (await canEncode(page, 'image/webp')) {
    const webp = await savedFile(page, () =>
      page.getByRole('button', { name: 'Save a.webp', exact: true }).click(),
    );
    expect(webp.bytes.subarray(8, 12).toString('ascii')).toBe('WEBP');
    // The label's claim, on a photo: smaller than the JPEG at the same quality.
    expect(webp.bytes.length).toBeLessThan(jpg.bytes.length);
  }
  watch.assertClean();
});
