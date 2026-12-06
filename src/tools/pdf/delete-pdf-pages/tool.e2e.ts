import type { Page } from '@playwright/test';
import {
  announced,
  bookOrder,
  captions,
  cells,
  command,
  make,
  makeBook,
  openWithPdfs,
} from '@e2e/page-grid';
import {
  expect,
  expectAccessible,
  expectNoSidewaysScroll,
  savedFile,
  test,
  watchPage,
} from '@e2e/support';

const TOOL = 'pdf/delete-pdf-pages';

const button = (page: Page, name: string | RegExp) =>
  page.getByRole('button', { name, exact: typeof name === 'string' });
const summary = (page: Page) => page.locator('[data-page-summary]');
const marked = (page: Page) =>
  cells(page).evaluateAll((all) =>
    all.flatMap((cell, index) =>
      cell.getAttribute('aria-selected') === 'true' ? [index + 1] : [],
    ),
  );

test('tap pages to mark them, type a range, and download the rest', async ({ page }) => {
  const watch = watchPage(page);
  await openWithPdfs(page, TOOL, [{ name: 'book.pdf', buffer: await makeBook(8) }], 8);
  await expect(
    page.getByRole('listbox', { name: 'Pages. Select the ones to delete.' }),
  ).toBeVisible();
  await expect(summary(page)).toHaveText('8 pages');

  // One tap marks, the next one takes it back: a slip costs one tap.
  await cells(page).nth(1).click();
  await expect(cells(page).nth(1)).toHaveAccessibleName('Page 2 of 8, will be deleted');
  await expect(cells(page).nth(1)).toHaveAttribute('aria-selected', 'true');
  await expect(announced(page)).toHaveText('1 page deleted.');
  await expect(summary(page)).toHaveText('Keeping 7 of 8 pages');
  // The page keeps its number; the sheet is struck through and carries a mark.
  expect(await captions(page)).toEqual(['1', '2', '3', '4', '5', '6', '7', '8']);
  await expect(cells(page).nth(1)).toHaveAttribute('data-removed', 'true');
  await cells(page).nth(1).click();
  await expect(cells(page).nth(1)).toHaveAccessibleName('Page 2 of 8');
  await expect(announced(page)).toHaveText('1 page restored.');

  // Typed pages are counted as they are in the file, whatever is already marked.
  await cells(page).nth(0).click();
  const range = page.getByRole('textbox', { name: 'Pages to delete' });
  await range.fill('3, 6-');
  await range.press('Enter');
  expect(await marked(page)).toEqual([1, 3, 6, 7, 8]);
  await expect(page.getByText('5 pages will be deleted, 3 kept.')).toBeVisible();
  await expectNoSidewaysScroll(page, 'the grid with marked pages');
  await expectAccessible(page, 'the grid with marked pages');

  await range.fill('0');
  await button(page, 'Mark for deletion').click();
  await expect(page.getByText('“0” is not a page number. Page numbers start at 1.')).toBeVisible();
  expect(await marked(page)).toEqual([1, 3, 6, 7, 8]);

  const download = await make(page, 'Make PDF', 'book-pages-deleted.pdf');
  const saved = await savedFile(page, () => download.click());
  expect(await bookOrder(saved.bytes)).toEqual([2, 4, 5]);
  watch.assertClean();
});

test('marks with the keyboard and with Shift, hides the marked pages, and undoes', async ({
  page,
}) => {
  await openWithPdfs(page, TOOL, [{ name: 'book.pdf', buffer: await makeBook(6) }], 6);
  await cells(page).nth(4).focus();
  await page.keyboard.press('Space');
  expect(await marked(page)).toEqual([5]);
  await page.keyboard.press('Space');
  expect(await marked(page)).toEqual([]);
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('Enter');
  expect(await marked(page)).toEqual([4]);
  await page.keyboard.press('Control+Home');
  await page.keyboard.press('Delete');
  expect(await marked(page)).toEqual([1, 4]);

  // Shift with a click marks everything from the last page touched.
  await cells(page).nth(1).click();
  await cells(page)
    .nth(2)
    .click({ modifiers: ['Shift'] });
  expect(await marked(page)).toEqual([1, 2, 3, 4]);

  // Select-all would mean "delete everything", so it does nothing here.
  await command(page, 'a');
  expect(await marked(page)).toEqual([1, 2, 3, 4]);

  // Hidden pages leave the grid; the others keep the numbers they have in the file.
  await button(page, 'Hide deleted (4)').click();
  await expect(cells(page)).toHaveCount(2);
  expect(await captions(page)).toEqual(['5', '6']);
  await expect(cells(page).first()).toHaveAccessibleName('Page 5 of 6');
  await button(page, 'Show deleted (4)').click();
  await expect(cells(page)).toHaveCount(6);

  await cells(page).nth(5).focus();
  await command(page, 'z');
  expect(await marked(page)).toEqual([1, 2, 4]);
  await command(page, 'Shift+z');
  expect(await marked(page)).toEqual([1, 2, 3, 4]);
  await button(page, 'Restore all').click();
  expect(await marked(page)).toEqual([]);
  await expect(announced(page)).toHaveText('4 pages restored.');
  await button(page, 'Undo').click();
  expect(await marked(page)).toEqual([1, 2, 3, 4]);

  const download = await make(page, 'Make PDF', 'book-pages-deleted.pdf');
  const saved = await savedFile(page, () => download.click());
  expect(await bookOrder(saved.bytes)).toEqual([5, 6]);
});

test('says why there is nothing to make', async ({ page }) => {
  await openWithPdfs(page, TOOL, [{ name: 'book.pdf', buffer: await makeBook(3) }], 3);
  const alert = page.getByRole('main').getByRole('alert');
  await button(page, 'Make PDF').click();
  await expect(alert).toContainText('No page is marked for deletion yet.');

  const range = page.getByRole('textbox', { name: 'Pages to delete' });
  await range.fill('all');
  await range.press('Enter');
  await button(page, 'Make PDF').click();
  await expect(alert).toContainText('Every page is marked for deletion.');
  await expect(alert).toContainText('A PDF needs at least one page. Tap a page to keep it.');
});

test('takes one PDF, and nothing in it moves', async ({ page }) => {
  await openWithPdfs(page, TOOL, [{ name: 'book.pdf', buffer: await makeBook(4) }], 4);
  // One document at a time: there is no way in for a second file.
  await expect(page.locator('input[type="file"]')).toHaveCount(0);
  await expect(button(page, 'Reverse order')).toHaveCount(0);
  await expect(button(page, 'Rotate right')).toHaveCount(0);

  // A drag is not a move here, and neither is the move key.
  const first = await cells(page).first().boundingBox();
  const last = await cells(page).nth(3).boundingBox();
  if (!first || !last) throw new Error('the pages are not on screen');
  await page.mouse.move(first.x + first.width / 2, first.y + first.height / 2);
  await page.mouse.down();
  await page.mouse.move(last.x + last.width * 0.8, last.y + last.height / 2, { steps: 8 });
  await page.mouse.up();
  await cells(page).first().focus();
  await page.keyboard.press('m');
  await page.keyboard.press('ArrowRight');
  expect(await captions(page)).toEqual(['1', '2', '3', '4']);
  await expect(page.locator('[data-drop-marker]')).toBeHidden();
});
