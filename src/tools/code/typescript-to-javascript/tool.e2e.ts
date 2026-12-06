import { expect, openTool, test, watchPage } from '@e2e/support';

test('strips types in the worker and points at a syntax error', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'code/typescript-to-javascript');
  const input = page.getByRole('textbox', { name: 'TypeScript' });
  const result = page.getByRole('textbox', { name: 'JavaScript' });
  await input.fill(
    'interface A { x: number }\nconst a: A = { x: 1 };\nexport const b = a?.x ?? 0;',
  );
  await expect(result).toHaveValue('\nconst a = { x: 1 };\nexport const b = a?.x ?? 0;');
  await input.fill('let a = 1;\nlet x: number = ;');
  await expect(page.getByText(/Line 2, column 17/)).toBeVisible();
  watch.assertClean();
});

test('compiles JSX for the automatic runtime', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'code/typescript-to-javascript');
  await page.getByRole('combobox', { name: 'JSX' }).selectOption('automatic');
  await page.getByRole('textbox', { name: 'TypeScript' }).fill('const e = <b>{n as number}</b>;');
  await expect(page.getByRole('textbox', { name: 'JavaScript' })).toHaveValue(
    'import {jsx as _jsx} from "react/jsx-runtime";const e = _jsx(\'b\', { children: n });',
  );
  watch.assertClean();
});
