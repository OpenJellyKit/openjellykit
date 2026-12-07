import { expect, openTool, test, watchPage } from '@e2e/support';

test('writes one request as fetch(), Axios and HTTPie, each with its own options', async ({
  page,
}) => {
  const watch = watchPage(page);
  await openTool(page, 'code/fetch-code-generator');
  const code = page.locator('pre').first();
  // The form: the page also lists the inputs for printing, under the same labels.
  const form = page.getByRole('region', { name: 'Request' });
  const client = form.getByRole('group', { name: 'Write for' });
  await expect(form.getByRole('radio', { name: 'fetch()' })).toBeChecked();
  await expect(code).toContainText("await fetch('https://api.example.com/v1/orders', {");
  await expect(form.getByRole('combobox', { name: 'Read the response as' })).toBeVisible();
  await expect(form.getByText('Throw on HTTP errors')).toBeVisible();

  await form.getByRole('textbox', { name: 'URL' }).fill('https://api.example.com/v1/orders/7');
  await client.getByText('Axios', { exact: true }).click();
  await expect(code).toContainText("await axios.post('https://api.example.com/v1/orders/7', data");
  await expect(form.getByRole('group', { name: 'Load Axios with' })).toBeVisible();
  await expect(form.getByRole('combobox', { name: 'Read the response as' })).toHaveCount(0);
  await form
    .getByRole('group', { name: 'Call' })
    .getByText('axios({ … })', { exact: true })
    .click();
  await expect(code).toContainText("url: 'https://api.example.com/v1/orders/7',");

  await client.getByText('HTTPie', { exact: true }).click();
  await expect(code).toContainText('http POST \\');
  await expect(code).toContainText('https://api.example.com/v1/orders/7 \\');
  await expect(code).toContainText('quantity:=2');
  await expect(form.getByRole('group', { name: 'Style' })).toHaveCount(0);
  await form.getByText('Follow redirects (--follow)').click();
  await expect(code).toContainText('http --follow \\\n  POST \\');

  // Back on fetch(), its options are as they were left, and HTTPie's are out of the way.
  await client.getByText('fetch()', { exact: true }).click();
  await expect(code).toContainText("await fetch('https://api.example.com/v1/orders/7', {");
  await expect(form.getByText('Follow redirects (--follow)')).toHaveCount(0);
  // A token in a header must never reach the address bar.
  expect(new URL(page.url()).hash).toBe('');
  watch.assertClean();
});
