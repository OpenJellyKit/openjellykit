import { expect, test } from '@playwright/test';

test.describe('code/ai-token-counter', () => {
  test('counts tokens live, renders token chips, switches encoding and updates cost', async ({
    page,
  }) => {
    await page.goto('/code/ai-token-counter/');

    const countEl = page.getByTestId('token-count');
    await expect(countEl).toBeVisible();
    const initialTokens = Number((await countEl.innerText()).replace(/,/g, ''));
    expect(initialTokens).toBeGreaterThan(40);

    const tokenMap = page.getByTestId('token-map');
    await expect(tokenMap.locator('button').first()).toBeVisible();

    // Switch to Code sample
    await page.getByRole('button', { name: 'Code', exact: true }).click();
    await expect(countEl).not.toHaveText(String(initialTokens));

    // Switch encoding family to SentencePiece and verify count updates
    await page.getByLabel('Encoding family').selectOption('sentencepiece');
    const spCount = Number((await countEl.innerText()).replace(/,/g, ''));
    expect(spCount).toBeGreaterThan(50);

    // Toggle whitespace markers
    await page.getByRole('switch', { name: 'Show spaces & newlines' }).click();
    await expect(tokenMap).toContainText('·');

    // Switch pricing tier preset to Reasoning and verify cost increases
    const costEl = page.getByTestId('total-cost');
    const costBefore = await costEl.innerText();
    await page.getByLabel('Pricing tier preset').selectOption('reasoning');
    await expect(costEl).not.toHaveText(costBefore);

    // Switch context window to 8K and enter custom prompt
    await page.getByLabel('Window size').selectOption('8192');
    const textarea = page.getByLabel('Prompt or text to count');
    await textarea.fill('Hello world 123456');
    // Under SentencePiece: "Hello", " world", " ", and 6 individual digits = 9 tokens
    await expect(countEl).toHaveText('9');

    // Under Modern BPE: "Hello", " world", " ", "123", "456" = 5 tokens
    await page.getByLabel('Encoding family').selectOption('modern-bpe');
    await expect(countEl).toHaveText('5');

    // Verify no horizontal overflow
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
    );
    expect(overflow).toBe(false);
  });
});
