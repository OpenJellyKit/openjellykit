import { expect, expectAccessible, expectNoSidewaysScroll, openTool, test } from '@e2e/support';

test('lists the problems in the sample with lines and rule names', async ({ page }) => {
  await openTool(page, 'code/html-validator');
  await page.getByRole('button', { name: 'Load sample input' }).click();
  const main = page.getByRole('main');
  await expect(main.getByText('The id “top” is already used by another element.')).toBeVisible();
  await expect(
    main.getByText('<center> is obsolete and should not be used.').first(),
  ).toBeVisible();
  await expect(main.getByText('The attribute name appears twice on this element.')).toBeVisible();
  await expect(main.getByRole('cell', { name: 'Tags closed and matched' }).first()).toBeVisible();
  await expectAccessible(page, 'html problems listed');
  await expectNoSidewaysScroll(page, 'html problems listed');
});

test('counts lone CR and CRLF line breaks in a file, and obeys the rule switches', async ({
  page,
}) => {
  await openTool(page, 'code/html-validator');
  await page.getByText('Fragment', { exact: true }).click();
  await page.locator('input[type="file"]').setInputFiles({
    name: 'page.html',
    mimeType: 'text/html',
    buffer: Buffer.from('<p>a</p>\r\n<p>b</p>\r<img src="x.png">'),
  });
  const main = page.getByRole('main');
  const row = main.getByRole('row').filter({ hasText: 'Images have alt text' });
  await expect(row.getByRole('cell').first()).toHaveText('3');
  await page.getByRole('switch', { name: 'Images have alt text' }).click();
  await expect(main.getByText('No problems found by the 7 rules that are on.')).toBeVisible();
});

test('stops a check that takes too long, says so, and checks the next HTML at once', async ({
  page,
}) => {
  test.slow();
  await openTool(page, 'code/html-validator');
  const input = page.locator('input[type="file"]');
  // Each unclosed "<!--" makes the tokenizer read to the end: far past the ten-second limit.
  await input.setInputFiles({
    name: 'slow.html',
    mimeType: 'text/html',
    buffer: Buffer.from('<!--'.repeat(200_000)),
  });
  const main = page.getByRole('main');
  await expect(main.getByText('Checking this HTML took too long and was stopped.')).toBeVisible({
    timeout: 30_000,
  });
  // Had the busy worker been left running, this check would wait behind it for a minute.
  await page.getByRole('button', { name: 'Remove slow.html' }).click();
  await input.setInputFiles({
    name: 'ok.html',
    mimeType: 'text/html',
    buffer: Buffer.from('<p>a</p>\n<img src="x.png">'),
  });
  await expect(main.getByRole('row').filter({ hasText: 'Images have alt text' })).toBeVisible();
});
