import { expect, openTool, test, watchPage } from '@e2e/support';

test('opens on Axios code for its own example', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'code/axios-code-generator');
  await expect(page.getByRole('radio', { name: 'Axios', exact: true })).toBeChecked();
  await expect(page.locator('pre').first()).toHaveText(
    [
      "import axios from 'axios';",
      '',
      'const data = {',
      "  name: 'Ada Lovelace',",
      "  email: 'ada@example.com',",
      "  plan: 'team',",
      '  seats: 5,',
      '};',
      '',
      "const response = await axios.post('https://api.example.com/v1/customers', data, {",
      '  headers: {',
      "    'Authorization': 'Bearer YOUR_TOKEN',",
      '  },',
      '});',
      'console.log(response.data);',
    ].join('\n'),
  );
  await page
    .getByRole('group', { name: 'Load Axios with' })
    .getByText('a script tag', { exact: true })
    .click();
  await expect(page.locator('pre').first()).not.toContainText('import axios');
  watch.assertClean();
});
