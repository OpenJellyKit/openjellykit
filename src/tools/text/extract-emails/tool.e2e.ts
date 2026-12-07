import { expect, openTool, test, watchPage } from '@e2e/support';

const TEXT =
  'Mail ann@example.com or see https://b.example.com/x. #Launch day with @sam_lee and #launch: 1,250 seats, call (415) 555-0142.';

test('pulls each kind of thing out of the same text as Find changes', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'text/extract-emails');
  const find = page.getByRole('combobox', { name: 'Find' });
  await expect(find).toHaveValue('emails');
  await page.getByRole('textbox', { name: 'Text to search' }).fill(TEXT);
  await expect(page.getByRole('textbox', { name: 'Found' })).toHaveValue('ann@example.com');

  await find.selectOption('urls');
  await expect(page.getByRole('textbox', { name: 'Found' })).toHaveValue('https://b.example.com/x');

  await find.selectOption('hashtags');
  await expect(page.getByRole('textbox', { name: 'Hashtags' })).toHaveValue('#Launch\t2');
  // The options are the chosen find's: the tally's here, not the address list's.
  await expect(page.getByRole('switch', { name: 'Show counts' })).toBeVisible();
  await expect(page.getByRole('switch', { name: 'Remove duplicates' })).toHaveCount(0);
  await page.getByRole('switch', { name: 'Ignore case' }).click();
  await expect(page.getByRole('textbox', { name: 'Hashtags' })).toHaveValue(
    '#Launch\t1\n#launch\t1',
  );

  await find.selectOption('mentions');
  await expect(page.getByRole('textbox', { name: 'Handles' })).toHaveValue('@sam_lee\t1');

  await find.selectOption('numbers');
  await expect(page.getByRole('textbox', { name: 'Numbers' })).toHaveValue('1250\n415\n555\n0142');
  await expect(page.getByText('Sum 2362')).toBeVisible();

  await find.selectOption('phones');
  await expect(page.getByRole('textbox', { name: 'Phone numbers' })).toHaveValue('(415) 555-0142');
  await expect(page.getByRole('textbox', { name: 'Country calling code' })).toHaveCount(0);
  await page.getByRole('group', { name: 'Write as' }).getByText('E.164', { exact: true }).click();
  await page.getByRole('textbox', { name: 'Country calling code' }).fill('1');
  await expect(page.getByRole('textbox', { name: 'Phone numbers' })).toHaveValue('+14155550142');
  watch.assertClean();
});

test('loads an example with something in it for the chosen find', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'text/extract-emails');
  await page.getByRole('button', { name: 'Load sample' }).click();
  await expect(page.getByRole('textbox', { name: 'Found' })).toHaveValue(
    'Jon.Park@example.com\nmaria.lopez@example.com\npress@example.org',
  );
  await page.getByRole('combobox', { name: 'Find' }).selectOption('phones');
  await expect(page.getByText('No phone numbers found.')).toBeVisible();
  await page.getByRole('button', { name: 'Load sample' }).click();
  await expect(page.getByRole('textbox', { name: 'Phone numbers' })).toHaveValue(
    /^\+44 20 7946 0958\n/,
  );
  await expect(page.getByText('6 phone numbers found.')).toBeVisible();
  watch.assertClean();
});
