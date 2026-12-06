import { expect, openTool, test, watchPage } from '@e2e/support';

test('builds a nested contents list with GitHub anchors', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'text/markdown-toc-generator');
  await page
    .getByRole('textbox', { name: 'Markdown' })
    .fill('# Guide\n\n## Install & run\n\n### Linux\n\n## Install & run\n');
  await expect(page.getByRole('textbox', { name: 'Table of contents' })).toHaveValue(
    '- [Install & run](#install--run)\n  - [Linux](#linux)\n- [Install & run](#install--run-1)',
  );
  watch.assertClean();
});
