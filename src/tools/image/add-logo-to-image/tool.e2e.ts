import { expect, makePng, openTool, pngSize, savedFile, test, watchPage } from '@e2e/support';

type Page = Parameters<typeof openTool>[0];

type Change = {
  /** Smallest box holding every pixel that differs from the original, edges included. */
  box: { left: number; top: number; right: number; bottom: number } | null;
  /** RGB of the original and of the result at `probe`. */
  before: number[];
  after: number[];
};

/** Where `after` differs from `before` (both PNGs of one size), as this browser decodes them. */
async function compare(
  page: Page,
  before: Buffer,
  after: Buffer,
  probe: [number, number],
): Promise<Change> {
  return page.evaluate(
    async ({ pair, probe }) => {
      const pixels = await Promise.all(
        pair.map(async (base64) => {
          const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
          const bitmap = await createImageBitmap(new Blob([bytes], { type: 'image/png' }));
          const canvas = document.createElement('canvas');
          canvas.width = bitmap.width;
          canvas.height = bitmap.height;
          const context = canvas.getContext('2d')!;
          context.drawImage(bitmap, 0, 0);
          return context.getImageData(0, 0, bitmap.width, bitmap.height);
        }),
      );
      const [a, b] = pixels as [ImageData, ImageData];
      let box: Change['box'] = null;
      for (let y = 0; y < a.height; y += 1) {
        for (let x = 0; x < a.width; x += 1) {
          const at = (y * a.width + x) * 4;
          const differs = [0, 1, 2].some((c) => Math.abs(a.data[at + c]! - b.data[at + c]!) > 2);
          if (!differs) continue;
          box = box
            ? {
                left: Math.min(box.left, x),
                top: Math.min(box.top, y),
                right: Math.max(box.right, x),
                bottom: Math.max(box.bottom, y),
              }
            : { left: x, top: y, right: x, bottom: y };
        }
      }
      const at = (probe[1] * a.width + probe[0]) * 4;
      return {
        box,
        before: [...a.data.slice(at, at + 3)],
        after: [...b.data.slice(at, at + 3)],
      };
    },
    { pair: [before.toString('base64'), after.toString('base64')], probe },
  );
}

test('starts in logo mode and stamps a logo on a photo', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'image/add-logo-to-image');
  await expect(page.getByRole('radio', { name: 'Logo' })).toBeChecked();
  await expect(page.getByLabel('Placement')).toHaveValue('bottom-right');
  await expect(page.getByLabel('Opacity')).toHaveValue('90');
  await expect(page.getByLabel('Size')).toHaveValue('15');
  const inputs = page.locator('input[type="file"]');
  const photo = makePng(400, 300);
  await inputs.last().setInputFiles({ name: 'photo.png', mimeType: 'image/png', buffer: photo });
  await expect(page.getByText('400 × 300 px')).toBeVisible();
  // Left half opaque, right half fully transparent.
  const logo = makePng(60, 30, { alpha: true });
  await inputs.first().setInputFiles({ name: 'mark.png', mimeType: 'image/png', buffer: logo });
  await expect(page.getByText('mark.png, 60 × 30 px')).toBeVisible();
  await page.getByRole('button', { name: 'Watermark images' }).click();
  const stamped = await savedFile(page, () =>
    page.getByRole('button', { name: 'Save photo-watermarked.png', exact: true }).click(),
  );
  const result = Buffer.from(stamped.bytes);
  expect(pngSize(result)).toEqual({ width: 400, height: 300 });

  // 15% of 400 px is a 60 × 30 logo; the margin is 3% of the shorter side, 9 px, so the logo
  // spans x 331-390 and y 261-290. Only its opaque left half (x 331-360) changes the photo.
  const change = await compare(page, photo, result, [341, 271]);
  expect(change.box).not.toBeNull();
  const { left, top, right, bottom } = change.box!;
  for (const [edge, value, expected] of [
    ['left', left, 331],
    ['top', top, 261],
    ['right', right, 360],
    ['bottom', bottom, 290],
  ] as const) {
    expect(Math.abs(value - expected), `${edge} edge at ${value}`).toBeLessThanOrEqual(1);
  }
  // Logo pixel (10, 10) is rgb(43, 88, 140); at 90% opacity 10% of the photo shows through.
  const logoPixel = [43, 88, 140];
  change.after.forEach((value, channel) => {
    const expected = 0.9 * logoPixel[channel]! + 0.1 * change.before[channel]!;
    expect(Math.abs(value - expected), `channel ${channel}`).toBeLessThanOrEqual(2);
  });
  watch.assertClean();
});

test('says what to do when no logo has been chosen', async ({ page }) => {
  await openTool(page, 'image/add-logo-to-image');
  await page
    .locator('input[type="file"]')
    .last()
    .setInputFiles({ name: 'photo.png', mimeType: 'image/png', buffer: makePng(400, 300) });
  await expect(page.getByText('400 × 300 px')).toBeVisible();
  await page.getByRole('button', { name: 'Watermark images' }).click();
  await expect(page.getByText('Choose a logo image above, or set Stamp to Text.')).toBeVisible();
  await expect(page.getByRole('button', { name: /^Save / })).toHaveCount(0);
});
