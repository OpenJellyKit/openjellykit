import { expect, makePng, openTool, pngSize, savedFile, test } from '@e2e/support';

const input = 'Base64 text or data URI';

test('decodes the sample and shows its size', async ({ page }) => {
  await openTool(page, 'image/base64-to-image');
  await page.getByRole('button', { name: 'Load a sample' }).click();
  await expect(page.getByRole('img', { name: 'The decoded SVG image' })).toBeVisible();
  await expect(page.getByText('SVG image decoded: 236 B.')).toBeVisible();
  await expect(page.getByText('120 × 80 px')).toBeVisible();
});

test('saves the bytes as what they are, not what the data URI claims', async ({ page }) => {
  await openTool(page, 'image/base64-to-image');
  const png = makePng(7, 5);
  await page
    .getByRole('textbox', { name: input })
    .fill(`data:image/jpeg;base64,${png.toString('base64')}`);
  await expect(
    page.getByText(/The data URI says image\/jpeg, but the bytes are PNG/),
  ).toBeVisible();
  await expect(page.getByText('7 × 5 px')).toBeVisible();
  const file = await savedFile(page, () =>
    page.getByRole('button', { name: 'Save image.png' }).click(),
  );
  expect(file.name).toBe('image.png');
  expect(pngSize(file.bytes)).toEqual({ width: 7, height: 5 });
  expect(file.bytes.equals(png)).toBe(true);
});

test('shows a hostile SVG only as a picture, so nothing in it runs', async ({ page }) => {
  await openTool(page, 'image/base64-to-image');
  const title = await page.title();
  const svg =
    '<svg xmlns="http://www.w3.org/2000/svg" width="40" height="30" onload="document.title=\'onload ran\'">' +
    '<script>document.title="script ran"</script>' +
    '<rect id="hostile-mark" width="40" height="30" fill="red"/></svg>';
  await page.getByRole('textbox', { name: input }).fill(Buffer.from(svg).toString('base64'));
  const preview = page.getByRole('img', { name: 'The decoded SVG image' });
  await expect(preview).toBeVisible();
  await expect(preview).toHaveJSProperty('tagName', 'IMG');
  await expect(page.getByText('40 × 30 px')).toBeVisible();
  // The markup never enters the page, and neither handler ran.
  await expect(page.locator('#hostile-mark')).toHaveCount(0);
  expect(await page.title()).toBe(title);
});

test('refuses text that is not Base64, and Base64 that is not an image', async ({ page }) => {
  await openTool(page, 'image/base64-to-image');
  const box = page.getByRole('textbox', { name: input });
  await box.fill('this is plainly not base64!');
  await expect(page.getByText('That is not valid Base64.')).toBeVisible();
  await box.fill(Buffer.from('{"just": "some json, not a picture"}').toString('base64'));
  await expect(
    page.getByText('This decodes to 36 bytes that are not an image in any format this tool knows.'),
  ).toBeVisible();
});
