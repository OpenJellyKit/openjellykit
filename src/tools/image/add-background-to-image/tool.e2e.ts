import {
  expect,
  jpegSize,
  makePng,
  openTool,
  otherWayToSave,
  pngSize,
  savedFile,
  test,
  watchPage,
} from '@e2e/support';
import type { Page } from '@playwright/test';

async function pixel(page: Page, x: number, y: number): Promise<number[]> {
  return page.getByRole('img', { name: /Preview of the picture/ }).evaluate(
    (canvas, [px, py]) => {
      const context = (canvas as HTMLCanvasElement).getContext('2d');
      return Array.from(context?.getImageData(px!, py!, 1, 1).data ?? []);
    },
    [x, y],
  );
}

test('fills the transparent half and saves a PNG of the same size', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'image/add-background-to-image');
  await page
    .locator('input[type="file"]')
    .last()
    .setInputFiles({
      name: 'cutout.png',
      mimeType: 'image/png',
      buffer: makePng(40, 20, { alpha: true }),
    });
  await expect(page.getByText('40 × 20 px').first()).toBeVisible();
  // The right half of the picture is transparent: the default white shows through it.
  await expect.poll(() => pixel(page, 35, 10)).toEqual([255, 255, 255, 255]);
  await expect(page.getByText(/^This picture has no transparent pixels/)).toHaveCount(0);

  const saved = await savedFile(page, () =>
    page.getByRole('button', { name: /^Save with-background\.png/ }).click(),
  );
  expect(pngSize(saved.bytes)).toEqual({ width: 40, height: 20 });
  watch.assertClean();
});

test('says so when the picture has no transparency', async ({ page }) => {
  await openTool(page, 'image/add-background-to-image');
  await page
    .locator('input[type="file"]')
    .last()
    .setInputFiles({ name: 'photo.png', mimeType: 'image/png', buffer: makePng(30, 30) });
  await expect(page.getByText(/^This picture has no transparent pixels/)).toBeVisible();
});

const cutout = () => ({
  name: 'cutout.png',
  mimeType: 'image/png',
  buffer: makePng(40, 20, { alpha: true }),
});

test('the notes follow each new picture, not only the first', async ({ page }) => {
  await openTool(page, 'image/add-background-to-image');
  const input = page.locator('input[type="file"]').last();
  const warning = page.getByText(/^This picture has no transparent pixels/);
  await input.setInputFiles({ name: 'a.png', mimeType: 'image/png', buffer: makePng(30, 30) });
  await expect(warning).toBeVisible();
  await page.getByRole('button', { name: 'Remove image' }).click();
  await input.setInputFiles({ name: 'b.png', mimeType: 'image/png', buffer: makePng(20, 20) });
  await expect(page.getByText('20 × 20 px').first()).toBeVisible();
  await expect(warning).toBeVisible();
  await page.getByRole('button', { name: 'Remove image' }).click();
  await input.setInputFiles(cutout());
  await expect(page.getByText('40 × 20 px').first()).toBeVisible();
  await expect(warning).toHaveCount(0);
});

test('feathering fades the edge pixel and leaves the inside alone', async ({ page }) => {
  await page.goto('/image/add-background-to-image/#color=%23ffffff');
  await page.locator('input[type="file"]').last().setInputFiles(cutout());
  // Column 19 is the last opaque one; its own colour is (124, 134, 140) at row 10.
  await expect.poll(() => pixel(page, 19, 10)).toEqual([124, 134, 140, 255]);
  const inside = await pixel(page, 5, 10);
  await page.getByRole('radio', { name: 'Strong' }).check({ force: true });
  // The edge pixel loses part of its opacity: on white, each channel moves towards 255 by the
  // same share. Its alpha, read back from the red channel, is between a third and 85%.
  await expect.poll(async () => (await pixel(page, 19, 10))[0]!).toBeGreaterThan(150);
  const [r, g, b] = await pixel(page, 19, 10);
  const alpha = (255 - r!) / (255 - 124);
  expect(alpha).toBeGreaterThan(0.33);
  expect(alpha).toBeLessThan(0.85);
  expect(Math.abs(g! - (alpha * 134 + (1 - alpha) * 255))).toBeLessThanOrEqual(3);
  expect(Math.abs(b! - (alpha * 140 + (1 - alpha) * 255))).toBeLessThanOrEqual(3);
  expect(await pixel(page, 5, 10)).toEqual(inside);
  // The transparent side stays the background: nothing spreads outwards.
  expect(await pixel(page, 21, 10)).toEqual([255, 255, 255, 255]);
});

test('a gradient runs the way its direction says', async ({ page }) => {
  await page.goto(
    '/image/add-background-to-image/#fill=gradient&from=%23000000&to=%23ffffff&direction=down',
  );
  await page.locator('input[type="file"]').last().setInputFiles(cutout());
  // Polled together, so a canvas not drawn yet (all zeros) cannot pass for the dark end.
  await expect
    .poll(async () => {
      const [top, bottom] = [await pixel(page, 35, 0), await pixel(page, 35, 19)];
      return top[3] === 255 && top[0]! < 20 && bottom[0]! > 235;
    })
    .toBe(true);
  await page.getByLabel('Direction', { exact: true }).selectOption('up-right');
  // Bottom left to top right: dark at the bottom left of the transparent half, light top right.
  await expect.poll(async () => (await pixel(page, 39, 0))[0]!).toBeGreaterThan(200);
  expect((await pixel(page, 21, 19))[0]).toBeLessThan((await pixel(page, 39, 0))[0]!);
});

test('a background photo covers or is contained, and the picker refuses a non-image', async ({
  page,
}) => {
  await page.goto('/image/add-background-to-image/#fill=photo&photoFit=cover&color=%23ffffff');
  await page.locator('input[type="file"]').last().setInputFiles(cutout());
  const picker = page.getByLabel('Choose a background photo');
  await picker.focus();
  await expect(picker).toBeFocused();
  // A text file is turned away by type; one that only claims to be a picture, once read.
  await picker.setInputFiles({
    name: 'notes.txt',
    mimeType: 'text/plain',
    buffer: Buffer.from('not a picture'),
  });
  await expect(page.getByText('notes.txt was not added')).toBeVisible();
  await picker.setInputFiles({
    name: 'fake.png',
    mimeType: 'image/png',
    buffer: Buffer.from('not a picture either'),
  });
  await expect(page.getByText('This file is not an image this tool can read.')).toBeVisible();

  // A tall photo, 20 × 40, behind a 40 × 20 picture.
  await page
    .getByLabel('Choose a background photo')
    .setInputFiles({ name: 'tall.png', mimeType: 'image/png', buffer: makePng(20, 40) });
  await expect(page.getByText('tall.png, 20 × 40 px')).toBeVisible();
  // Cover: scaled to 40 × 80 and centred, so the photo is under every transparent pixel.
  await expect.poll(async () => (await pixel(page, 38, 10))[2]!).toBe(140);
  await page.getByRole('radio', { name: 'Contain' }).check({ force: true });
  // Contain: scaled to 10 × 20 in the middle, the color fills the sides.
  await expect.poll(() => pixel(page, 38, 10)).toEqual([255, 255, 255, 255]);
  expect((await pixel(page, 20, 10))[2]).toBe(140);

  const jpgItem = await otherWayToSave(page, 'Save as JPG');
  const saved = await savedFile(page, () => jpgItem.click());
  expect(jpegSize(saved.bytes)).toEqual({ width: 40, height: 20 });
});
