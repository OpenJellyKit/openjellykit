import { expect, openTool, test, watchPage } from '@e2e/support';

test('opens on an HTTPie command for its own example', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'code/httpie-command-generator');
  await expect(page.getByRole('radio', { name: 'HTTPie' })).toBeChecked();
  const command = page.locator('pre').first();
  const form = page.getByRole('region', { name: 'Request' });
  await expect(command).toHaveText(
    [
      'http POST \\',
      "  'https://api.example.com/v1/tickets?notify=true' \\",
      "  'Authorization:Bearer YOUR_TOKEN' \\",
      '  X-Request-Id:7f3a9c \\',
      "  'title=Printer on floor 3 is offline' \\",
      '  priority:=2 \\',
      '  \'tags:=["hardware","office"]\'',
    ].join('\n'),
  );
  await form.getByText('One argument per line').click();
  await expect(command).not.toContainText('\\\n');
  await form.getByText('Build without sending (--offline)').click();
  await expect(command).toContainText('http --offline POST');
  watch.assertClean();
});
