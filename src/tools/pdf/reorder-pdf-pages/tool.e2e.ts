import type { Page } from '@playwright/test';
import {
  announced,
  bookOrder,
  captions,
  cells,
  command,
  dragWithFinger,
  dragWithMouse,
  make,
  makeBook,
  openWithPdfs,
  shownOrder,
} from '@e2e/page-grid';
import { expect, savedFile, test, watchPage } from '@e2e/support';

const TOOL = 'pdf/reorder-pdf-pages';

const button = (page: Page, name: string | RegExp) =>
  page.getByRole('button', { name, exact: typeof name === 'string' });

test('drag pages into a new order and download it', async ({ page }) => {
  const watch = watchPage(page);
  await openWithPdfs(page, TOOL, [{ name: 'minutes.pdf', buffer: await makeBook(6) }], 6);
  expect(await captions(page)).toEqual(['1', '2', '3', '4', '5', '6']);

  await dragWithMouse(page, 4, 0);
  expect(await captions(page)).toEqual([
    '1 · was 5',
    '2 · was 1',
    '3 · was 2',
    '4 · was 3',
    '5 · was 4',
    '6',
  ]);
  await expect(cells(page).first()).toHaveAccessibleName('Page 1, was 5, of 6');
  await expect(page.getByText('New order: 5, 1-4, 6')).toBeVisible();

  // To the very end: dropped after the last page.
  await dragWithMouse(page, 1, 5, 'after');
  expect(await shownOrder(page)).toEqual([5, 2, 3, 4, 6, 1]);

  const download = await make(page, 'Make PDF', 'minutes-reordered.pdf');
  const saved = await savedFile(page, () => download.click());
  expect(await bookOrder(saved.bytes)).toEqual([5, 2, 3, 4, 6, 1]);
  watch.assertClean();
});

test('a long press moves a page under a finger, and selected pages move together', async ({
  page,
}) => {
  await openWithPdfs(page, TOOL, [{ name: 'minutes.pdf', buffer: await makeBook(6) }], 6);
  await dragWithFinger(page, 5, 0);
  expect(await shownOrder(page)).toEqual([6, 1, 2, 3, 4, 5]);

  await cells(page).nth(1).click();
  await cells(page).nth(2).click();
  await dragWithFinger(page, 2, 5, 'after');
  expect(await shownOrder(page)).toEqual([6, 3, 4, 5, 1, 2]);
});

test('keyboard, reverse, original order and undo', async ({ page }) => {
  await openWithPdfs(page, TOOL, [{ name: 'minutes.pdf', buffer: await makeBook(5) }], 5);

  // Nothing has moved yet, and the tool says so instead of making a copy.
  await button(page, 'Make PDF').click();
  await expect(page.getByRole('main').getByRole('alert')).toContainText(
    'The pages are still in their original order.',
  );
  await expect(button(page, 'Original order')).toBeDisabled();

  await cells(page).nth(4).focus();
  await page.keyboard.press('Enter');
  await expect(announced(page)).toContainText('Page picked up.');
  await page.keyboard.press('Home');
  await expect(announced(page)).toHaveText('Position 1 of 5.');
  await page.keyboard.press('Enter');
  await expect(announced(page)).toHaveText('Dropped at position 1 of 5.');
  expect(await shownOrder(page)).toEqual([5, 1, 2, 3, 4]);
  await expect(cells(page).first()).toBeFocused();

  await button(page, 'Reverse order').click();
  expect(await shownOrder(page)).toEqual([4, 3, 2, 1, 5]);
  await expect(announced(page)).toHaveText('Order reversed.');

  // With pages selected, only those change places.
  await cells(page).nth(0).click();
  await cells(page).nth(4).click();
  await button(page, 'Reverse order').click();
  expect(await shownOrder(page)).toEqual([5, 3, 2, 1, 4]);

  await cells(page).nth(2).focus();
  await command(page, 'z');
  expect(await shownOrder(page)).toEqual([4, 3, 2, 1, 5]);
  await button(page, 'Undo').click();
  expect(await shownOrder(page)).toEqual([5, 1, 2, 3, 4]);
  await button(page, 'Redo').click();
  expect(await shownOrder(page)).toEqual([4, 3, 2, 1, 5]);

  await button(page, 'Original order').click();
  expect(await captions(page)).toEqual(['1', '2', '3', '4', '5']);
  await expect(announced(page)).toHaveText('Back in the original order.');
  await button(page, 'Undo').click();

  const download = await make(page, 'Make PDF', 'minutes-reordered.pdf');
  const saved = await savedFile(page, () => download.click());
  expect(await bookOrder(saved.bytes)).toEqual([4, 3, 2, 1, 5]);
});

test('undo while pages are picked up puts them back and undoes nothing else', async ({ page }) => {
  await openWithPdfs(page, TOOL, [{ name: 'minutes.pdf', buffer: await makeBook(4) }], 4);
  await cells(page).first().focus();
  await page.keyboard.press('Enter');
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Enter');
  expect(await shownOrder(page)).toEqual([2, 1, 3, 4]);

  await cells(page).nth(3).focus();
  await page.keyboard.press('Enter');
  await page.keyboard.press('ArrowLeft');
  expect(await shownOrder(page)).toEqual([2, 1, 4, 3]);
  await command(page, 'z');
  await expect(announced(page)).toHaveText('Move cancelled. Nothing changed.');
  expect(await shownOrder(page)).toEqual([2, 1, 3, 4]);

  // The move before it is still there, and still the one step undo takes back.
  await page.keyboard.press('Enter');
  await page.keyboard.press('Escape');
  expect(await shownOrder(page)).toEqual([2, 1, 3, 4]);
  await button(page, 'Undo').click();
  expect(await shownOrder(page)).toEqual([1, 2, 3, 4]);
  await expect(button(page, 'Undo')).toBeDisabled();
});

test('a file made before the pages moved again is withdrawn, and says why', async ({ page }) => {
  await openWithPdfs(page, TOOL, [{ name: 'minutes.pdf', buffer: await makeBook(3) }], 3);
  await button(page, 'Reverse order').click();
  const download = await make(page, 'Make PDF', 'minutes-reordered.pdf');
  await button(page, 'Original order').click();
  await expect(download).toHaveCount(0);
  await expect(page.getByRole('status').filter({ hasText: 'The pages changed' })).toHaveText(
    'The pages changed since this file was made. Make it again to include the changes.',
  );
  // Back to the order it was made from: the file is offered again.
  await button(page, 'Undo').click();
  await expect(download).toBeVisible();
  await expect(page.getByText('The pages changed')).toHaveCount(0);
});

test('only moves pages: nothing here deletes or turns them', async ({ page }) => {
  await openWithPdfs(page, TOOL, [{ name: 'minutes.pdf', buffer: await makeBook(3) }], 3);
  await expect(button(page, 'Delete')).toHaveCount(0);
  await expect(button(page, 'Rotate right')).toHaveCount(0);
  await expect(button(page, 'Split here')).toHaveCount(0);
  await cells(page).first().focus();
  await page.keyboard.press('Delete');
  await page.keyboard.press('r');
  await expect(cells(page).first()).toHaveAccessibleName('Page 1 of 3');
  await expect(button(page, 'Undo')).toBeDisabled();
  // One document: there is no way in for a second file.
  await expect(page.locator('input[type="file"]')).toHaveCount(0);
});
