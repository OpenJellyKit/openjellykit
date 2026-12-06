import { unzipSync } from 'fflate';
import { expect, makePng, openTool, savedFile, test, watchPage } from '@e2e/support';

type Page = Parameters<typeof openTool>[0];
type Pixels = { width: number; height: number; data: number[] };

/** A PNG's pixels as this browser decodes it. */
async function decode(page: Page, png: Uint8Array): Promise<Pixels> {
  return page.evaluate(async (base64) => {
    const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
    const bitmap = await createImageBitmap(new Blob([bytes], { type: 'image/png' }));
    const canvas = document.createElement('canvas');
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const context = canvas.getContext('2d')!;
    context.drawImage(bitmap, 0, 0);
    const { data } = context.getImageData(0, 0, bitmap.width, bitmap.height);
    return { width: bitmap.width, height: bitmap.height, data: [...data] };
  }, Buffer.from(png).toString('base64'));
}

/** The part of `whole` that starts at (left, top) and is as large as `part`. */
function region(whole: Pixels, left: number, top: number, part: Pixels): number[] {
  const out: number[] = [];
  for (let y = 0; y < part.height; y += 1) {
    const at = ((top + y) * whole.width + left) * 4;
    out.push(...whole.data.slice(at, at + part.width * 4));
  }
  return out;
}

async function split(
  page: Page,
  png: Buffer,
  described: string,
): Promise<Record<string, Uint8Array>> {
  await page
    .locator('input[type="file"]')
    .setInputFiles({ name: 'spread.png', mimeType: 'image/png', buffer: png });
  await expect(page.getByText(described)).toBeVisible();
  await page.getByRole('button', { name: 'Split image' }).click();
  const zip = await savedFile(page, () =>
    page.getByRole('button', { name: /Save all as ZIP/ }).click(),
  );
  return unzipSync(zip.bytes);
}

test('cuts an odd-width image into a left and a right half', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'image/split-image-in-half');
  await expect(page.getByLabel('Rows', { exact: true })).toHaveValue('1');
  await expect(page.getByLabel('Columns', { exact: true })).toHaveValue('2');
  const source = makePng(91, 40);
  const files = await split(page, source, '91 × 40 px');
  expect(Object.keys(files).sort()).toEqual(['spread-01.png', 'spread-02.png']);
  const whole = await decode(page, source);
  const left = await decode(page, files['spread-01.png']!);
  const right = await decode(page, files['spread-02.png']!);
  // The left half takes the odd column; together the halves are the picture, column for column.
  expect([left.width, left.height, right.width, right.height]).toEqual([46, 40, 45, 40]);
  expect(left.data).toEqual(region(whole, 0, 0, left));
  expect(right.data).toEqual(region(whole, 46, 0, right));

  // Each half can also be saved on its own, from the list of the two files.
  await page.locator('summary', { hasText: 'Show 2 files' }).click();
  const single = await savedFile(page, () =>
    page.getByRole('button', { name: 'Save spread-02.png', exact: true }).click(),
  );
  expect(single.name).toBe('spread-02.png');
  expect(Buffer.from(single.bytes).equals(Buffer.from(files['spread-02.png']!))).toBe(true);
  watch.assertClean();
});

test('cuts into a top and a bottom half with two rows and one column', async ({ page }) => {
  await openTool(page, 'image/split-image-in-half');
  await page.getByLabel('Rows', { exact: true }).fill('2');
  await page.getByLabel('Columns', { exact: true }).fill('1');
  const source = makePng(40, 91);
  const files = await split(page, source, '40 × 91 px');
  const whole = await decode(page, source);
  const top = await decode(page, files['spread-01.png']!);
  const bottom = await decode(page, files['spread-02.png']!);
  expect([top.width, top.height, bottom.width, bottom.height]).toEqual([40, 46, 40, 45]);
  expect(top.data).toEqual(region(whole, 0, 0, top));
  expect(bottom.data).toEqual(region(whole, 0, 46, bottom));
});
