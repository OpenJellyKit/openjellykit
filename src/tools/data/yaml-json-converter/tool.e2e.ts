import { expect, openTool, test, watchPage } from '@e2e/support';

test('converts YAML to JSON and reports a syntax error with its line', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'data/yaml-json-converter');
  const input = page.getByRole('textbox', { name: 'YAML or JSON' });
  await input.fill('name: Zoë\nports: [80, 443]\n');
  await expect(page.getByRole('textbox', { name: 'Result' })).toHaveValue(
    '{\n  "name": "Zoë",\n  "ports": [\n    80,\n    443\n  ]\n}\n',
  );
  await input.fill('a: 1\na: 2\n');
  await expect(page.getByText('the problem is on line 2, column 1')).toBeVisible();
  watch.assertClean();
});
