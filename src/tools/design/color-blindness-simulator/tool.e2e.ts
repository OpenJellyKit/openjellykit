import { expect, makePng, openTool, test, watchPage } from '@e2e/support';

test('simulates an uploaded image next to the original', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'design/color-blindness-simulator');
  await page.getByLabel('Vision type').selectOption('achroma');
  await page
    .locator('input[type="file"]')
    .setInputFiles({ name: 'gradient.png', mimeType: 'image/png', buffer: makePng(120, 80) });

  const canvas = page.locator('canvas').first();
  // Two 120 px panes and the 16 px gap between them.
  await expect(canvas).toHaveAttribute('width', '256');
  await expect
    .poll(() =>
      canvas.evaluate((element: HTMLCanvasElement) => {
        const context = element.getContext('2d');
        if (!context) return null;
        const left = Array.from(context.getImageData(100, 10, 1, 1).data);
        const right = Array.from(context.getImageData(236, 10, 1, 1).data);
        return { left, right };
      }),
    )
    .toMatchObject({
      // The original keeps its color; the simulation is grey.
      left: [expect.any(Number), expect.any(Number), 140, 255],
      right: expect.arrayContaining([255]),
    });
  const right = await canvas.evaluate((element: HTMLCanvasElement) =>
    Array.from(element.getContext('2d')!.getImageData(236, 10, 1, 1).data),
  );
  expect(right[0]).toBe(right[1]);
  expect(right[1]).toBe(right[2]);
  watch.assertClean();
});
