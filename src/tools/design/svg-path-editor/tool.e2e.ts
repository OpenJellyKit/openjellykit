import { expect, test } from '@playwright/test';

const URL = '/design/svg-path-editor/';

test.describe('design/svg-path-editor', () => {
  test('renders default preset canvas, converts to relative, minifies and edits coordinates', async ({
    page,
  }) => {
    await page.goto(URL);

    // Canvas and default Heart preset are rendered immediately
    const canvas = page.getByRole('img', { name: 'Interactive SVG path preview canvas' });
    await expect(canvas).toBeVisible();

    const textarea = page.getByRole('textbox', { name: 'SVG path data (d) or <svg> markup' });
    await expect(textarea).toHaveValue(/^M 50 86/);

    // Switch to Arc badge preset
    await page.getByRole('button', { name: 'Arc badge', exact: true }).click();
    await expect(textarea).toHaveValue(/A 16 16/);

    // Convert to Relative
    await page.getByRole('button', { name: 'Relative', exact: true }).click();
    await expect(textarea).toHaveValue(/^M 28 16 h 44 a 16 16/);

    // Convert back to Absolute
    await page.getByRole('button', { name: 'Absolute', exact: true }).click();
    await expect(textarea).toHaveValue(/^M 28 16 H 72 A 16 16/);

    // Enable Minify and confirm compact output
    const beforeLen = (await textarea.inputValue()).length;
    await page.getByRole('switch', { name: 'Minify' }).click();
    const afterLen = (await textarea.inputValue()).length;
    expect(afterLen).toBeLessThan(beforeLen);

    // Paste full <svg> markup and verify extraction notice
    await textarea.fill('<svg viewBox="0 0 100 100"><path d="M 10 10 L 90 10 L 50 90 Z" /></svg>');
    await expect(
      page.getByText('Extracted the first <path d="..."> from the pasted SVG markup.'),
    ).toBeVisible();
    await expect(page.getByText('4 cmds')).toBeVisible();

    // Scale 2x transform updates path coordinates
    await page.getByRole('button', { name: '2×', exact: true }).click();
    await expect(textarea).toHaveValue(/20/);
  });
});
