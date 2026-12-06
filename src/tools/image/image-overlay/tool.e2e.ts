import { expect, makePng, pngSize, savedFile, test, toolReady, watchPage } from '@e2e/support';
import type { Page } from '@playwright/test';

/** The preview's top-left pixel, where both test pictures are (0, 0, 140). */
async function corner(page: Page): Promise<number[]> {
  return page
    .getByRole('img', { name: /Preview of the top picture/ })
    .evaluate((canvas) =>
      Array.from(
        (canvas as HTMLCanvasElement).getContext('2d')?.getImageData(0, 0, 1, 1).data ?? [],
      ),
    );
}

async function expectCorner(page: Page, blue: number) {
  await expect
    .poll(async () => {
      const [r, g, b, a] = await corner(page);
      return r! <= 1 && g! <= 1 && Math.abs(b! - blue) <= 2 && a === 255;
    })
    .toBe(true);
}

test('blends with multiply, screen and overlay as the arithmetic says, at the base size', async ({
  page,
}) => {
  const watch = watchPage(page);
  // The top picture is as wide as the base, so the two line up pixel for pixel.
  await page.goto('/image/image-overlay/#scale=100&blend=multiply');
  await toolReady(page);
  const inputs = page.locator('input[type="file"]');
  await inputs
    .last()
    .setInputFiles({ name: 'base.png', mimeType: 'image/png', buffer: makePng(40, 20) });
  await expect(page.getByText('40 × 20 px').first()).toBeVisible();
  await expect(
    page.getByText('Choose the top picture above to lay it over this one.'),
  ).toBeVisible();
  await inputs
    .first()
    .setInputFiles({ name: 'top.png', mimeType: 'image/png', buffer: makePng(40, 20) });
  await expect(page.getByText('top.png, 40 × 20 px')).toBeVisible();

  // 140/255 blended with itself: multiply 77, screen 203, overlay 151.
  await expectCorner(page, 77);
  await page.getByLabel('Blend mode', { exact: true }).selectOption('screen');
  await expectCorner(page, 203);
  await page.getByLabel('Blend mode', { exact: true }).selectOption('overlay');
  await expectCorner(page, 151);
  await expect(page.getByText(/^Overlay: raises contrast/)).toBeVisible();

  const saved = await savedFile(page, () =>
    page.getByRole('button', { name: /^Save overlay\.png/ }).click(),
  );
  expect(pngSize(saved.bytes)).toEqual({ width: 40, height: 20 });
  watch.assertClean();
});

async function pixelAt(page: Page, x: number, y: number): Promise<number[]> {
  return page
    .getByRole('img', { name: /Preview of the top picture/ })
    .evaluate(
      (canvas, [px, py]) =>
        Array.from(
          (canvas as HTMLCanvasElement).getContext('2d')?.getImageData(px!, py!, 1, 1).data ?? [],
        ),
      [x, y],
    );
}

/** Every channel within 2 of the value worked out from the compositing formulas. */
async function expectPixel(page: Page, x: number, y: number, expected: number[]) {
  await expect
    .poll(async () => {
      const actual = await pixelAt(page, x, y);
      return actual.every((value, index) => Math.abs(value - expected[index]!) <= 2)
        ? expected
        : actual;
    })
    .toEqual(expected);
}

test('different colors, a half-transparent base and opacity blend as the formulas say', async ({
  page,
}) => {
  // Turned half a turn, the top picture puts its pixel (29, 14) on the base's (10, 5).
  await page.goto('/image/image-overlay/#scale=100&rotation=180&blend=multiply');
  await toolReady(page);
  const inputs = page.locator('input[type="file"]');
  // The base is opaque on its left half and transparent on its right half.
  await inputs.last().setInputFiles({
    name: 'base.png',
    mimeType: 'image/png',
    buffer: makePng(40, 20, { alpha: true }),
  });
  await inputs
    .first()
    .setInputFiles({ name: 'top.png', mimeType: 'image/png', buffer: makePng(40, 20) });
  await expect(page.getByText('top.png, 40 × 20 px')).toBeVisible();

  // Base (65, 67, 140) under top (190, 188, 140). Soft light would give (96, 97, 145) and hard
  // light (158, 156, 151), so each mode below is told apart from its neighbours.
  const blend = page.getByLabel('Blend mode', { exact: true });
  await expectPixel(page, 10, 5, [48, 49, 77, 255]);
  await blend.selectOption('screen');
  await expectPixel(page, 10, 5, [207, 206, 203, 255]);
  await blend.selectOption('overlay');
  await expectPixel(page, 10, 5, [97, 99, 151, 255]);

  // Half opacity: half the multiplied colour, half the base.
  await blend.selectOption('multiply');
  await page.getByLabel('Opacity', { exact: true }).fill('50');
  await expectPixel(page, 10, 5, [57, 58, 108, 255]);
  // Where the base is transparent there is nothing to blend with: the top shows at half opacity.
  await expectPixel(page, 30, 5, [59, 188, 140, 128]);
  // Opacity 0 leaves the base exactly as it was.
  await page.getByLabel('Opacity', { exact: true }).fill('0');
  await expectPixel(page, 10, 5, [65, 67, 140, 255]);
  await expectPixel(page, 30, 5, [0, 0, 0, 0]);
});

test('the notes follow a second base picture', async ({ page }) => {
  await page.goto('/image/image-overlay/');
  await toolReady(page);
  const base = page.locator('input[type="file"]').last();
  const hint = page.getByText('Choose the top picture above to lay it over this one.');
  await base.setInputFiles({ name: 'a.png', mimeType: 'image/png', buffer: makePng(30, 30) });
  await expect(hint).toBeVisible();
  await page.getByRole('button', { name: 'Remove image' }).click();
  await base.setInputFiles({ name: 'b.png', mimeType: 'image/png', buffer: makePng(20, 10) });
  await expect(page.getByText('20 × 10 px').first()).toBeVisible();
  await expect(hint).toBeVisible();
});

test('an anchor and offsets put the top picture on the pixel', async ({ page }) => {
  // A 10 × 10 top picture (a quarter of the base's width) at the bottom right, moved 4 px left.
  await page.goto('/image/image-overlay/#scale=25&position=bottom-right&offsetX=-10');
  await toolReady(page);
  const inputs = page.locator('input[type="file"]');
  await inputs
    .last()
    .setInputFiles({ name: 'base.png', mimeType: 'image/png', buffer: makePng(40, 20) });
  await inputs
    .first()
    .setInputFiles({ name: 'top.png', mimeType: 'image/png', buffer: makePng(10, 10) });
  await expect(page.getByText('top.png, 10 × 10 px')).toBeVisible();
  // The top picture covers columns 26 to 35 and rows 10 to 19.
  await expectPixel(page, 26, 10, [0, 0, 140, 255]);
  await expectPixel(page, 35, 19, [255, 255, 140, 255]);
  await expectPixel(page, 25, 10, [163, 134, 140, 255]);
  await expectPixel(page, 36, 19, [235, 255, 140, 255]);
  await expectPixel(page, 26, 9, [170, 121, 140, 255]);

  // Top left, moved 2 px down (10% of the base's height): columns 0 to 9, rows 2 to 11.
  await page.getByLabel('Position', { exact: true }).selectOption('top-left');
  await page.getByLabel('Move right', { exact: true }).fill('0');
  await page.getByLabel('Move down', { exact: true }).fill('10');
  await expectPixel(page, 0, 2, [0, 0, 140, 255]);
  await expectPixel(page, 9, 11, [255, 255, 140, 255]);
  await expectPixel(page, 0, 1, [0, 13, 140, 255]);
  await expectPixel(page, 10, 11, [65, 148, 140, 255]);
});
