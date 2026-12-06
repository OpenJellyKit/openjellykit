import { expect, openTool, test, watchPage } from '@e2e/support';

test('extracts a table with merged cells using the browser’s own parser', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'data/html-table-to-csv');
  await page
    .getByRole('textbox', { name: 'HTML' })
    .fill(
      '<table><tr><th>Day</th><th colspan="2">Slot</th></tr><tr><td rowspan="2">Mon</td><td>a &amp; b</td><td>c</td></tr><tr><td>Zoë</td><td>李</td></tr></table>',
    );
  await expect(page.getByRole('textbox', { name: 'Extracted tables' })).toHaveValue(
    'Day,Slot,Slot\nMon,a & b,c\nMon,Zoë,李\n',
  );
  watch.assertClean();
});
