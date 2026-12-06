import { expect, openTool, test, watchPage } from '@e2e/support';

test('generates interfaces from a JSON sample', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'code/json-to-typescript');
  await page.getByRole('textbox', { name: 'JSON' }).fill('[{"id": 1}, {"id": 2, "name": "x"}]');
  await expect(page.getByRole('textbox', { name: 'TypeScript' })).toHaveValue(
    'export type Root = RootItem[];\n\nexport interface RootItem {\n  id: number;\n  name?: string;\n}\n',
  );
  watch.assertClean();
});
