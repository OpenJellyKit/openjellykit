import { expect, test } from '@playwright/test';

test('files/text-encoding-converter detects samples, switches target encoding, and fixes mojibake', async ({
  page,
}) => {
  await page.goto('/files/text-encoding-converter/');

  // Default Windows-1252 CSV sample decodes cleanly with Euro & smart quotes
  await expect(page.getByText('Café Montmartre')).toBeVisible();
  await expect(page.getByText('€14.50')).toBeVisible();

  // Switch to Shift_JIS binary sample
  await page.getByRole('button', { name: 'Shift_JIS note' }).click();
  await expect(page.getByText('日本語テキスト')).toBeVisible();

  // Switch target encoding to US-ASCII to trigger unmappable character count
  await page.getByLabel('Target encoding').selectOption('ascii');
  await expect(page.getByText(/cannot be represented directly/i)).toBeVisible();

  // Switch to Fix mojibake mode and verify automatic CP1252 repair
  await page.getByText('Fix mojibake', { exact: true }).click();
  await expect(
    page.getByText('Café Montmartre — “Fresh espresso” for €4.50 (Zürich & São Paulo)'),
  ).toBeVisible();

  // Test double-encoded UTF-8 mojibake sample
  await page.getByRole('button', { name: 'Double UTF-8' }).click();
  await expect(
    page.getByText('Resumé for François - naïve & façade (Zürich & São Paulo)'),
  ).toBeVisible();
});
