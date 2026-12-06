import { expect, openTool, test, watchPage } from '@e2e/support';

test('adds decimals exactly by keyboard and by tapping, with tape and memory', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'calc/basic-calculator');
  const display = page.locator('#basic-calculator-display');
  const tape = page.getByRole('list', { name: 'Tape' });
  await expect(display).toHaveText('0');

  await page.keyboard.type('0.1+0.2');
  await page.keyboard.press('Enter');
  await expect(display).toHaveText('0.3');
  await expect(tape.getByRole('listitem')).toHaveText(['0.1 + 0.2 = 0.3']);

  await page.getByRole('button', { name: 'Clear all' }).click();
  for (const name of ['Digit 1', 'Digit 2', 'Digit 0', 'Digit 0', 'Plus', 'Digit 5', 'Percent']) {
    await page.getByRole('button', { name, exact: true }).click();
  }
  await page.getByRole('button', { name: 'Equals' }).click();
  await expect(display).toHaveText('1,260');
  await page.getByRole('button', { name: 'Memory add' }).click();
  await expect(page.getByText('Memory: 1,260')).toBeVisible();

  await page.getByRole('button', { name: 'Digit 7' }).click();
  await page.getByRole('button', { name: 'Divided by' }).click();
  await page.getByRole('button', { name: 'Digit 0' }).click();
  await page.getByRole('button', { name: 'Equals' }).click();
  await expect(display).toHaveText('Cannot divide by zero');

  await page.getByRole('button', { name: 'Memory recall' }).click();
  await expect(display).toHaveText('1,260');
  await expect(tape.getByRole('listitem')).toHaveCount(2);
  await page.getByRole('button', { name: 'Clear tape' }).click();
  await expect(page.getByText('No sums yet')).toBeVisible();
  watch.assertClean();
});

test('a key held down presses once, except digits and backspace', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'calc/basic-calculator');
  const display = page.locator('#basic-calculator-display');
  const tape = page.getByRole('list', { name: 'Tape' });
  await expect(display).toHaveText('0');

  await page.keyboard.type('2+3');
  // A second keyboard.down of a key still held is the browser's auto-repeat (repeat: true).
  await page.keyboard.down('Enter');
  await page.keyboard.down('Enter');
  await page.keyboard.down('Enter');
  await page.keyboard.up('Enter');
  await expect(display).toHaveText('5');
  await expect(tape.getByRole('listitem')).toHaveCount(1);
  await page.keyboard.press('Enter');
  await expect(display).toHaveText('8');

  await page.keyboard.down('F9');
  await page.keyboard.down('F9');
  await page.keyboard.up('F9');
  await expect(display).toHaveText('-8');

  await page.keyboard.type('1234');
  await page.keyboard.down('Backspace');
  await page.keyboard.down('Backspace');
  await page.keyboard.up('Backspace');
  await expect(display).toHaveText('12');
  watch.assertClean();
});
