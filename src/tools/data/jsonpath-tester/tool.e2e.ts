import { expect, openTool, test, watchPage } from '@e2e/support';

test('queries the sample, refuses a filter in words, and reads an opened file', async ({
  page,
}) => {
  const watch = watchPage(page);
  await openTool(page, 'data/jsonpath-tester');
  await page.getByRole('button', { name: 'Load sample input' }).click();
  await expect(page.getByText('4 matches.')).toBeVisible();
  await expect(page.getByText('Moby Dick').first()).toBeVisible();

  const path = page.getByRole('textbox', { name: 'JSONPath' });
  await path.fill('$..book[?(@.price < 10)]');
  await expect(
    page.getByText('Filter expressions such as [?(@.price < 10)] are not available here.'),
  ).toBeVisible();

  await path.fill('$..price');
  await expect(page.getByText('5 matches.')).toBeVisible();

  await page.locator('input[type="file"]').setInputFiles({
    name: 'numbers.json',
    mimeType: 'application/json',
    buffer: Buffer.from('{"a": [1, 2, 3]}'),
  });
  await path.fill('$.a[-1:]');
  await expect(page.getByText('1 match.')).toBeVisible();
  watch.assertClean();
});
