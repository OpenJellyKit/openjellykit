import { expect, openTool, test, watchPage } from '@e2e/support';

test('converts docker run to Compose and back', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'code/docker-run-to-compose');
  const input = page.getByRole('textbox', { name: 'Input' });
  await input.fill('docker run -d --name cache -p 6379:6379 redis:7');
  const result = page.getByRole('textbox', { name: 'Result' });
  await expect(result).toHaveValue(
    'services:\n  cache:\n    image: redis:7\n    container_name: cache\n    ports:\n      - "6379:6379"\n',
  );
  await expect(page.getByText('Left out -d')).toBeVisible();
  await page.getByRole('radio', { name: 'Compose → docker run' }).check({ force: true });
  await input.fill(
    'services:\n  db:\n    image: postgres:17\n    environment:\n      POSTGRES_PASSWORD: secret\n',
  );
  await expect(result).toHaveValue(
    'docker run \\\n  -d \\\n  -e POSTGRES_PASSWORD=secret \\\n  postgres:17\n',
  );
  watch.assertClean();
});
