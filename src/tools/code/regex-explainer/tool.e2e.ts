import { expect, expectAccessible, expectNoSidewaysScroll, openTool, test } from '@e2e/support';

test('explains a pattern token by token and draws its railroad diagram', async ({ page }) => {
  await openTool(page, 'code/regex-explainer');
  await page.getByRole('textbox', { name: 'Regular expression' }).fill('/^(?<word>\\w+)\\s*$/i');
  const main = page.getByRole('main');
  await expect(main.getByText('Capturing group 1, named “word”.', { exact: false })).toBeVisible();
  await expect(main.getByText('One or more times, as many as possible:')).toBeVisible();
  await expect(main.getByText('i (ignore case)', { exact: false })).toBeVisible();
  const diagram = main.getByRole('img', { name: /Railroad diagram of the pattern/ });
  await expect(diagram).toBeVisible();
  await expect(diagram.locator('text', { hasText: 'group 1 “word”' })).toHaveCount(1);
  await expectAccessible(page, 'regex explained');
});

test('a long pattern scrolls inside its diagram, not the page', async ({ page }) => {
  await openTool(page, 'code/regex-explainer');
  await page
    .getByRole('textbox', { name: 'Regular expression' })
    .fill('(?:alpha|beta|gamma)+\\d{2,4}[A-Z]{3}_suffix_text_here(?=end)'.repeat(3));
  await expect(page.getByRole('main').getByRole('img', { name: /Railroad diagram/ })).toBeVisible();
  await expectNoSidewaysScroll(page, 'long pattern');
});

test('reports a syntax error in words and loads the example', async ({ page }) => {
  await openTool(page, 'code/regex-explainer');
  await page.getByRole('textbox', { name: 'Regular expression' }).fill('a(b');
  await expect(page.getByRole('main').getByRole('alert')).toContainText(
    'That pattern is not a valid regular expression.',
  );
  await page.getByRole('button', { name: 'Load an example' }).click();
  await expect(
    page.getByRole('main').getByText('Capturing group 3, named “day”.', { exact: false }),
  ).toBeVisible();
});

test('turns away a pattern over its 2 KB limit, in words, and keeps the last one', async ({
  page,
}) => {
  await openTool(page, 'code/regex-explainer');
  const box = page.getByRole('textbox', { name: 'Regular expression' });
  await box.fill('a+b');
  const main = page.getByRole('main');
  await expect(main.getByText('One or more times, as many as possible:')).toBeVisible();
  await box.fill('a'.repeat(3000));
  await expect(main.getByRole('alert')).toContainText('This tool works on up to 2');
  await expect(box).toHaveValue('a+b');
});
