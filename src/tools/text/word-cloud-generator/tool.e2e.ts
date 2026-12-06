import { expect, openTool, savedFile, test } from '@e2e/support';

test('makes a cloud from the sample and downloads PNG and SVG', async ({ page }) => {
  await openTool(page, 'text/word-cloud-generator');
  await page.getByRole('button', { name: 'Load a sample text' }).click();

  const picture = page.getByRole('img', { name: /^Word cloud of/ });
  await expect(picture).toBeVisible({ timeout: 20_000 });
  await expect(picture).toHaveAttribute('aria-label', /The largest are .*library/);
  await expect(page.getByText(/ placed\.$/).first()).toBeVisible();
  // The text alternative: every word with its count.
  const table = page.getByRole('table');
  // The most frequent words of the sample tie at 3; ties are listed alphabetically.
  await expect(table.getByRole('row').nth(1)).toContainText('garden');
  await expect(table.getByRole('row').nth(1)).toContainText('3');

  const png = await savedFile(page, () =>
    page.getByRole('button', { name: 'Download PNG' }).click(),
  );
  expect(png.savedAs).toBe('word-cloud.png');
  expect(png.bytes.subarray(1, 4).toString('latin1')).toBe('PNG');
  expect(png.bytes.readUInt32BE(16)).toBe(1200);
  expect(png.bytes.readUInt32BE(20)).toBe(630);

  const svg = await savedFile(page, () =>
    page.getByRole('button', { name: 'Download SVG' }).click(),
  );
  expect(svg.savedAs).toBe('word-cloud.svg');
  const markup = svg.bytes.toString('utf8');
  expect(markup).toContain('<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630"');
  expect(markup).toContain('>library</text>');
});

test('shuffles to a new arrangement and escapes hostile words', async ({ page }) => {
  await openTool(page, 'text/word-cloud-generator');
  await page.locator('label', { hasText: 'Word, count list' }).click();
  // Upright words only, so the one below can be checked: 30 letters at the largest
  // size are wider than the picture in any font, and fit a few sizes smaller.
  await page.getByRole('group', { name: 'Rotation' }).locator('label', { hasText: 'None' }).click();
  const long = 'n'.repeat(30);
  await page
    .getByRole('textbox', { name: 'Text to make a cloud from' })
    .fill(
      `<script>alert(1)</script>, 9\n${long}, 8\n<i>"&"</i>, 7\nTom & Jerry, 5\nquiet, 3\nloud, 2`,
    );
  const picture = page.getByRole('img', { name: /^Word cloud of/ });
  await expect(picture).toBeVisible({ timeout: 20_000 });
  const table = page.getByRole('table');
  await expect(table).toContainText('<script>alert(1)</script>');
  await expect(table).toContainText('<i>"&"</i>');
  // A word drawn smaller than its count calls for is named, not passed off as rarer.
  await expect(table.getByRole('row').filter({ hasText: long })).toContainText(
    'smaller than its count',
  );
  await expect(page.getByText(/had no room at the size/)).toBeVisible();

  await expect(picture).toHaveAttribute('aria-label', /^Word cloud of 6 words\./);
  const first = await picture.evaluate((canvas: HTMLCanvasElement) => canvas.toDataURL());
  await page.getByRole('button', { name: 'Shuffle' }).click();
  await expect
    .poll(() => picture.evaluate((canvas: HTMLCanvasElement) => canvas.toDataURL()))
    .not.toBe(first);
  await expect(picture).toHaveAttribute('aria-label', /^Word cloud of 6 words\./);

  const svg = await savedFile(page, () =>
    page.getByRole('button', { name: 'Download SVG' }).click(),
  );
  const markup = svg.bytes.toString('utf8');
  expect(markup).not.toContain('<script');
  expect(markup).not.toContain('<i>');
  expect(markup).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
  expect(markup).toContain('&lt;i&gt;&quot;&amp;&quot;&lt;/i&gt;');
  expect(markup).toContain('Tom &amp; Jerry');
});

test('points at the wrong line of a list', async ({ page }) => {
  await openTool(page, 'text/word-cloud-generator');
  await page.locator('label', { hasText: 'Word, count list' }).click();
  await page.getByRole('textbox', { name: 'Text to make a cloud from' }).fill('fine, 2\nbroken');
  await expect(
    page.getByRole('alert').filter({ hasText: 'Line 2 is not a word followed by a count.' }),
  ).toBeVisible();
});
