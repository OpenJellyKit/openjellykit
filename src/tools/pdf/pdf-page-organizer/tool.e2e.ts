import type { Page } from '@playwright/test';
import { unzipSync } from 'fflate';
import {
  addPdfs,
  announced,
  bookOrder,
  bookPages,
  captions,
  cells,
  centre,
  command,
  dragWithFinger,
  dragWithMouse,
  flick,
  make,
  makeBook,
  makeProtectedPdf,
  openWithPdfs,
  shownOrder,
} from '@e2e/page-grid';
import {
  expect,
  expectAccessible,
  expectNoSidewaysScroll,
  openTool,
  savedFile,
  test,
  watchPage,
} from '@e2e/support';

const TOOL = 'pdf/pdf-page-organizer';

const button = (page: Page, name: string | RegExp) =>
  page.getByRole('button', { name, exact: typeof name === 'string' });
const summary = (page: Page) => page.locator('[data-page-summary]');
/**
 * The empty drop area, as the device shows it: drop words with a mouse, one large "Choose PDFs"
 * button on a touch screen with no hover (the compact area that follows a file shows neither).
 */
async function emptyDropArea(page: Page) {
  const touch = await page.evaluate(
    () => matchMedia('(hover: none) and (pointer: coarse)').matches,
  );
  return page.getByText(touch ? 'Choose PDFs' : 'Drop PDFs to lay their pages out', {
    exact: true,
  });
}
const columns = (page: Page) =>
  page
    .getByRole('listbox')
    .evaluate((grid) => getComputedStyle(grid).gridTemplateColumns.split(' ').length);

test('lays the pages out as named, selectable thumbnails', async ({ page }) => {
  const watch = watchPage(page);
  await openWithPdfs(page, TOOL, [{ name: 'book.pdf', buffer: await makeBook(7) }], 7);

  await expect(page.getByRole('listbox', { name: 'Pages' })).toBeVisible();
  await expect(cells(page).first()).toHaveAccessibleName('Page 1 of 7');
  await expect(cells(page).nth(6)).toHaveAccessibleName('Page 7 of 7');
  // Pages get their picture as they near the screen; on a phone the last row is still below it.
  await expect(cells(page).first()).toHaveAttribute('data-thumb', 'ready');
  await cells(page).nth(6).scrollIntoViewIfNeeded();
  await expect(page.locator('[data-thumb="ready"]')).toHaveCount(7);
  expect(await captions(page)).toEqual(['1', '2', '3', '4', '5', '6', '7']);

  // The paper has the shape of the page before and after its picture arrives.
  const shape = await cells(page)
    .first()
    .locator('[data-page-frame]')
    .evaluate(
      (frame) => frame.getBoundingClientRect().width / frame.getBoundingClientRect().height,
    );
  expect(shape).toBeCloseTo(281 / 400, 1);

  await cells(page).nth(2).click();
  await expect(cells(page).nth(2)).toHaveAttribute('aria-selected', 'true');
  await expect(summary(page)).toHaveText('1 selected');
  await button(page, 'Rotate right').click();
  await expect(cells(page).nth(2)).toHaveAccessibleName('Page 3 of 7, rotated 90 degrees');
  // A turn is shown by turning the sheet: the paper is now wider than tall, and nothing was redrawn.
  const turned = await cells(page)
    .nth(2)
    .locator('[data-page-frame]')
    .evaluate(
      (frame) => frame.getBoundingClientRect().width / frame.getBoundingClientRect().height,
    );
  expect(turned).toBeCloseTo(400 / 283, 1);
  await expect(cells(page).nth(2)).toHaveAttribute('data-thumb', 'ready');

  // With every bar showing and a page selected, deleted and split, the page still fits a
  // phone and passes the accessibility scan, in this project's theme.
  await button(page, 'Split here').click();
  await button(page, 'Delete').click();
  await cells(page).nth(4).click();
  await expectNoSidewaysScroll(page, 'the organizer with pages');
  await expectAccessible(page, 'the organizer with pages');

  await button(page, 'Select none').click();
  await expect(summary(page)).toHaveText('Keeping 6 of 7 pages');
  watch.assertClean();
});

test('reorders across two files by dragging, and writes what is shown', async ({ page }) => {
  const watch = watchPage(page);
  await openWithPdfs(
    page,
    TOOL,
    [
      { name: 'first.pdf', buffer: await makeBook(3) },
      { name: 'second.pdf', buffer: await makeBook(3, 500) },
    ],
    6,
  );
  expect(await captions(page)).toEqual([
    '1 · A1',
    '2 · A2',
    '3 · A3',
    '4 · B1',
    '5 · B2',
    '6 · B3',
  ]);
  await expect(cells(page).nth(4)).toHaveAccessibleName('Page 5, B2, of 6, from second.pdf');

  // B2 to the very front, into the other file.
  await dragWithMouse(page, 4, 0);
  expect(await captions(page)).toEqual([
    '1 · B2',
    '2 · A1',
    '3 · A2',
    '4 · A3',
    '5 · B1',
    '6 · B3',
  ]);

  // Two selected pages travel together: A1 and A3 go after B3.
  await cells(page).nth(1).click();
  await cells(page).nth(3).click();
  await dragWithMouse(page, 3, 5, 'after');
  expect(await captions(page)).toEqual([
    '1 · B2',
    '2 · A2',
    '3 · B1',
    '4 · B3',
    '5 · A1',
    '6 · A3',
  ]);

  const download = await make(page, 'Make PDF', 'second-organized.pdf');
  const saved = await savedFile(page, () => download.click());
  expect((await bookPages(saved.bytes, 0)).map((entry) => entry.width)).toEqual([
    502, 282, 501, 503, 281, 283,
  ]);
  watch.assertClean();
});

test('a long press lifts a page under a finger; a flick does not', async ({ page }) => {
  await openWithPdfs(page, TOOL, [{ name: 'book.pdf', buffer: await makeBook(4) }], 4);
  await flick(page, 0);
  expect(await shownOrder(page)).toEqual([1, 2, 3, 4]);
  await expect(cells(page).first()).toHaveAttribute('aria-selected', 'false');

  await dragWithFinger(page, 0, 2, 'after');
  expect(await shownOrder(page)).toEqual([2, 3, 1, 4]);
  await expect(button(page, 'Undo')).toBeEnabled();
});

test('real touches: a resting finger drags a page without scrolling the screen', async ({
  page,
  browserName,
  hasTouch,
}) => {
  test.skip(
    browserName !== 'chromium' || !hasTouch,
    'needs real touch input, which only Chromium can be sent',
  );
  await openWithPdfs(page, TOOL, [{ name: 'book.pdf', buffer: await makeBook(8) }], 8);
  // The first two rows, clear of the bars at the top and bottom of the screen.
  await cells(page)
    .first()
    .evaluate((cell) => window.scrollBy(0, cell.getBoundingClientRect().top - 150));
  const base = await page.evaluate(() => window.scrollY);
  const first = await cells(page).first().boundingBox();
  const fourth = await cells(page).nth(3).boundingBox();
  if (!first || !fourth) throw new Error('the pages are not on screen');
  const from = { x: first.x + first.width / 2, y: first.y + first.height / 2 };
  const to = { x: fourth.x + fourth.width * 0.8, y: fourth.y + fourth.height / 2 };
  const touch = await page.context().newCDPSession(page);
  const send = (type: 'touchStart' | 'touchMove' | 'touchEnd', at?: { x: number; y: number }) =>
    touch.send('Input.dispatchTouchEvent', { type, touchPoints: at ? [at] : [] });

  // Counts the times the browser takes a touch away from the page to scroll with it.
  await page.evaluate(() => {
    const seen = window as unknown as { taken: number };
    seen.taken = 0;
    window.addEventListener('pointercancel', () => (seen.taken += 1), true);
  });
  const taken = () => page.evaluate(() => (window as unknown as { taken: number }).taken);

  // A swipe is the browser's: it takes the touch to scroll, and no page moves or is selected.
  /** Waits until the screen has stopped moving, and says where it is. */
  const settled = async (): Promise<number> => {
    let last = Number.NaN;
    await expect
      .poll(
        async () => {
          const now = await page.evaluate(() => window.scrollY);
          const still = now === last;
          last = now;
          return still;
        },
        { intervals: [150] },
      )
      .toBe(true);
    return last;
  };
  await send('touchStart', from);
  for (let step = 1; step <= 6; step += 1) {
    await send('touchMove', { x: from.x, y: from.y - step * 20 });
  }
  // The finger stops before it leaves, so the screen does not coast on.
  await page.waitForTimeout(250);
  await send('touchEnd');
  await expect.poll(taken).toBe(1);
  expect(await settled(), 'the swipe scrolled the screen').toBeGreaterThan(base + 40);
  expect(await shownOrder(page)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
  await expect(cells(page).first()).toHaveAttribute('aria-selected', 'false');
  await page.evaluate((y) => window.scrollTo(0, y), base);
  expect(await settled()).toBe(base);

  // A finger that rests first lifts the page. From then on the touch is the page's: the
  // browser does not take it, the screen stays where it is, and the page lands where it is put.
  await send('touchStart', from);
  await page.waitForTimeout(500);
  for (let step = 1; step <= 8; step += 1) {
    await send('touchMove', {
      x: from.x + ((to.x - from.x) * step) / 8,
      y: from.y + ((to.y - from.y) * step) / 8,
    });
  }
  await expect(page.locator('[data-drop-marker]')).toBeVisible();
  await send('touchEnd');
  expect(await shownOrder(page)).toEqual([2, 3, 4, 1, 5, 6, 7, 8]);
  expect(await taken()).toBe(1);
  expect(await page.evaluate(() => window.scrollY)).toBe(base);
});

test('scrolls the page when a drag nears the bottom of the screen', async ({ page }) => {
  await openWithPdfs(page, TOOL, [{ name: 'book.pdf', buffer: await makeBook(60) }], 60);
  const start = await centre(page, 0);
  const base = await page.evaluate(() => window.scrollY);
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move(start.x + 20, start.y + 20, { steps: 3 });
  const height = page.viewportSize()?.height ?? 800;
  await page.mouse.move(start.x, height - 8, { steps: 5 });
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(base + 300);
  // Escape puts the page back where it was.
  await page.keyboard.press('Escape');
  await page.mouse.up();
  await expect(page.locator('[data-drop-marker]')).toBeHidden();
  expect((await shownOrder(page)).slice(0, 3)).toEqual([1, 2, 3]);
  await expect(button(page, 'Undo')).toBeDisabled();
});

test('works from the keyboard alone, and says what happens', async ({ page }) => {
  const watch = watchPage(page);
  await openWithPdfs(page, TOOL, [{ name: 'book.pdf', buffer: await makeBook(12) }], 12);
  const across = await columns(page);
  const grid = cells(page);

  // Arrow keys move the focus in two dimensions.
  await grid.first().focus();
  await page.keyboard.press('ArrowRight');
  await expect(grid.nth(1)).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect(grid.nth(1 + across)).toBeFocused();
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('ArrowLeft');
  await expect(grid.first()).toBeFocused();
  await page.keyboard.press('End');
  await expect(grid.nth(across - 1)).toBeFocused();
  await page.keyboard.press('Home');
  await expect(grid.first()).toBeFocused();

  // Space toggles, Shift extends, Control+A takes everything, Escape lets go.
  await page.keyboard.press('Space');
  await expect(grid.first()).toHaveAttribute('aria-selected', 'true');
  await page.keyboard.press('Shift+ArrowRight');
  await page.keyboard.press('Shift+ArrowRight');
  await expect(summary(page)).toHaveText('3 selected');
  await expect(grid.nth(2)).toHaveAttribute('aria-selected', 'true');
  await page.keyboard.press('Shift+ArrowLeft');
  await expect(summary(page)).toHaveText('2 selected');
  await command(page, 'a');
  await expect(summary(page)).toHaveText('12 selected');
  await expect(announced(page)).toHaveText('12 pages selected.');
  await page.keyboard.press('Escape');
  await expect(summary(page)).toHaveText('12 pages');

  // R rotates, Delete removes, Control+Z undoes.
  await page.keyboard.press('Home');
  await page.keyboard.press('r');
  await expect(grid.first()).toHaveAccessibleName('Page 1 of 12, rotated 90 degrees');
  await expect(announced(page)).toHaveText('1 page rotated right.');
  await page.keyboard.press('Shift+R');
  await expect(grid.first()).toHaveAccessibleName('Page 1 of 12');
  await page.keyboard.press('Delete');
  await expect(grid.first()).toHaveAccessibleName('Deleted, was 1');
  await expect(announced(page)).toHaveText('1 page deleted.');
  await expect(summary(page)).toHaveText('Keeping 11 of 12 pages');
  await command(page, 'z');
  await expect(grid.first()).toHaveAccessibleName('Page 1 of 12');
  await expect(announced(page)).toHaveText('Undone.');

  // Move mode: pick up, walk, drop. Every step is announced.
  await page.keyboard.press('m');
  await expect(announced(page)).toHaveText(
    'Page picked up. Arrow keys move it, Enter drops it, Escape cancels.',
  );
  await expect(grid.first()).toHaveAccessibleName('Page 1 of 12, being moved');
  await page.keyboard.press('ArrowRight');
  await expect(announced(page)).toHaveText('Position 2 of 12.');
  await page.keyboard.press('ArrowDown');
  await expect(announced(page)).toHaveText(`Position ${2 + across} of 12.`);
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('ArrowRight');
  await expect(announced(page)).toHaveText('Position 3 of 12.');
  await page.keyboard.press('Enter');
  await expect(announced(page)).toHaveText('Dropped at position 3 of 12.');
  expect((await shownOrder(page)).slice(0, 4)).toEqual([2, 3, 1, 4]);
  // The focus travelled with the page.
  await expect(grid.nth(2)).toBeFocused();
  await expect(grid.nth(2)).toHaveAccessibleName('Page 3, was 1, of 12');

  // The whole move is one step to undo.
  await command(page, 'z');
  expect((await shownOrder(page)).slice(0, 4)).toEqual([1, 2, 3, 4]);
  await command(page, 'y');
  expect((await shownOrder(page)).slice(0, 4)).toEqual([2, 3, 1, 4]);

  // Escape puts a page that is being moved back, and leaves no step behind.
  await command(page, 'z');
  await grid.first().focus();
  await page.keyboard.press('Enter');
  await page.keyboard.press('End');
  await expect(announced(page)).toHaveText('Position 12 of 12.');
  await page.keyboard.press('Escape');
  await expect(announced(page)).toHaveText('Move cancelled. Nothing changed.');
  expect((await shownOrder(page)).slice(0, 4)).toEqual([1, 2, 3, 4]);
  // A step would have thrown away what can be redone; it is still there.
  await expect(button(page, 'Redo')).toBeEnabled();

  // Several selected pages are picked up together.
  await grid.nth(1).focus();
  await page.keyboard.press('Space');
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Space');
  await page.keyboard.press('m');
  await expect(announced(page)).toContainText('2 pages picked up.');
  await page.keyboard.press('Home');
  await expect(announced(page)).toHaveText('Positions 1 to 2 of 12.');
  await page.keyboard.press('Enter');
  expect((await shownOrder(page)).slice(0, 5)).toEqual([2, 4, 1, 3, 5]);
  watch.assertClean();
});

test('deleted pages stay as ghosts until hidden, and come back', async ({ page }) => {
  await openWithPdfs(page, TOOL, [{ name: 'book.pdf', buffer: await makeBook(5) }], 5);
  await cells(page).nth(1).click();
  await cells(page).nth(3).click();
  await button(page, 'Delete').click();
  await expect(cells(page)).toHaveCount(5);
  expect(await captions(page)).toEqual([
    '1',
    'Deleted · was 2',
    '2 · was 3',
    'Deleted · was 4',
    '3 · was 5',
  ]);
  await expect(cells(page).nth(1)).toHaveAttribute('data-removed', 'true');

  // One tap on Restore undoes the slip for the pages still selected.
  await cells(page).nth(3).click();
  await button(page, 'Restore').click();
  expect(await captions(page)).toEqual(['1', '2', '3', 'Deleted · was 4', '4 · was 5']);

  await button(page, 'Hide deleted (1)').click();
  await expect(cells(page)).toHaveCount(4);
  expect(await shownOrder(page)).toEqual([1, 2, 3, 5]);
  await button(page, 'Show deleted (1)').click();
  await expect(cells(page)).toHaveCount(5);

  const download = await make(page, 'Make PDF', 'book-organized.pdf');
  const saved = await savedFile(page, () => download.click());
  expect(await bookOrder(saved.bytes)).toEqual([1, 2, 3, 5]);

  // Changing the pages withdraws the file that was made from the old ones. The keys work
  // from wherever the click left the focus: Safari leaves it on the page, not on the button.
  await command(page, 'z');
  await expect(download).toBeHidden();
  expect(await captions(page)).toEqual([
    '1',
    'Deleted · was 2',
    '2 · was 3',
    'Deleted · was 4',
    '3 · was 5',
  ]);
});

test('selects by typed range, odd and even, and by file', async ({ page }) => {
  await openWithPdfs(page, TOOL, [{ name: 'book.pdf', buffer: await makeBook(9) }], 9);
  const range = page.getByRole('textbox', { name: 'Pages to select' });
  await range.fill('2-4, 8-');
  await range.press('Enter');
  await expect(summary(page)).toHaveText('5 selected');
  await expect(cells(page).nth(7)).toHaveAttribute('aria-selected', 'true');
  await expect(cells(page).nth(4)).toHaveAttribute('aria-selected', 'false');

  await range.fill('12');
  await button(page, 'Select').click();
  await expect(
    page.getByText('“12” goes past the end of the document. This PDF has 9 pages.'),
  ).toBeVisible();
  await expect(summary(page)).toHaveText('5 selected');

  await button(page, 'Select odd pages').click();
  await expect(summary(page)).toHaveText('5 selected');
  await expect(cells(page).nth(8)).toHaveAttribute('aria-selected', 'true');
  await button(page, 'Select even pages').click();
  await expect(summary(page)).toHaveText('4 selected');
  await button(page, 'Select all pages').click();
  await expect(summary(page)).toHaveText('9 selected');
  await button(page, 'Select none').click();
  await expect(summary(page)).toHaveText('9 pages');

  await addPdfs(page, { name: 'annex.pdf', buffer: await makeBook(2, 500) });
  await expect(cells(page)).toHaveCount(11);
  await page.getByRole('button', { name: 'annex.pdf, 2 pages' }).click();
  await expect(summary(page)).toHaveText('2 selected');
  await expect(cells(page).nth(10)).toHaveAttribute('aria-selected', 'true');

  // What is said is what was selected, which a copy makes more than the file's page count.
  await button(page, 'Duplicate').click();
  await expect(cells(page)).toHaveCount(13);
  await page.getByRole('button', { name: 'annex.pdf, 2 pages' }).click();
  await expect(summary(page)).toHaveText('4 selected');
  await expect(announced(page)).toHaveText('4 pages selected.');
});

test('duplicates, adds blank pages, and splits into a ZIP of parts', async ({ page }) => {
  const watch = watchPage(page);
  await openWithPdfs(page, TOOL, [{ name: 'book.pdf', buffer: await makeBook(4) }], 4);

  await cells(page).nth(0).click();
  await button(page, 'Duplicate').click();
  await expect(cells(page)).toHaveCount(5);
  expect(await shownOrder(page)).toEqual([1, 1, 2, 3, 4]);

  // The copy is what is selected now; a blank page goes after it, in its size.
  await button(page, 'Add blank page').click();
  await expect(cells(page)).toHaveCount(6);
  await expect(cells(page).nth(2)).toHaveAccessibleName('Page 3, blank, of 6');
  await expect(cells(page).nth(2).locator('[data-label="Blank"]')).toBeVisible();

  await button(page, 'Select none').click();
  await cells(page).nth(4).click();
  await button(page, 'Split here').click();
  await expect(cells(page).nth(4)).toHaveAccessibleName('Page 5, was 3, of 6, starts part 2');
  await expect(cells(page).nth(4).locator('[data-label="Part 2"]')).toBeVisible();

  const download = await make(page, 'Make 2 PDFs (ZIP)', 'book-parts.zip');
  const saved = await savedFile(page, () => download.click());
  const parts = unzipSync(saved.bytes);
  expect(Object.keys(parts).sort()).toEqual(['book-part-01.pdf', 'book-part-02.pdf']);
  const first = await bookPages(parts['book-part-01.pdf']!);
  expect(first.map((entry) => entry.width)).toEqual([281, 281, 281, 282]);
  expect(first[2]?.height).toBe(400);
  expect(await bookOrder(parts['book-part-02.pdf']!)).toEqual([3, 4]);

  // Removing the split goes back to one PDF.
  await button(page, 'Remove split').click();
  await expect(button(page, 'Make PDF')).toBeVisible();
  watch.assertClean();
});

test('writes turns into the file', async ({ page }) => {
  await openWithPdfs(page, TOOL, [{ name: 'book.pdf', buffer: await makeBook(3) }], 3);
  await cells(page).nth(1).click();
  await button(page, 'Rotate left').click();
  await button(page, 'Select none').click();
  await cells(page).nth(2).click();
  await button(page, 'Rotate right').click();
  await button(page, 'Rotate right').click();
  const download = await make(page, 'Make PDF', 'book-organized.pdf');
  const saved = await savedFile(page, () => download.click());
  expect((await bookPages(saved.bytes)).map((entry) => entry.rotation)).toEqual([0, 270, 180]);
});

test('says why there is nothing to save, and can start over', async ({ page }) => {
  await openWithPdfs(page, TOOL, [{ name: 'book.pdf', buffer: await makeBook(2) }], 2);
  await button(page, 'Make PDF').click();
  const alert = page.getByRole('main').getByRole('alert');
  await expect(alert).toContainText('Nothing has changed yet.');

  await button(page, 'Select all pages').click();
  await button(page, 'Delete').click();
  await button(page, 'Make PDF').click();
  await expect(alert).toContainText('There are no pages left to save.');

  await button(page, 'Start over').click();
  await expect(await emptyDropArea(page)).toBeVisible();
  await expect(cells(page)).toHaveCount(0);
});

test('turns away what is not a PDF without losing the pages already there', async ({ page }) => {
  await openWithPdfs(page, TOOL, [{ name: 'book.pdf', buffer: await makeBook(2) }], 2);
  await addPdfs(page, { name: 'notes.pdf', buffer: Buffer.from('this is not a PDF at all') });
  await expect(page.getByRole('main').getByRole('alert')).toContainText(
    'notes.pdf could not be read as a PDF.',
  );
  await expect(cells(page)).toHaveCount(2);
  await button(page, 'Dismiss').click();
  await expect(page.getByRole('main').getByRole('alert')).toHaveCount(0);
});

test('asks for the password of a protected file, shows it, and says it cannot be saved', async ({
  page,
}) => {
  await openTool(page, TOOL);
  await addPdfs(page, {
    name: 'sealed.pdf',
    buffer: makeProtectedPdf(3, { userPassword: 'open sesame', ownerPassword: 'owner' }),
  });
  const dialog = page.getByRole('dialog', { name: 'sealed.pdf needs a password' });
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText('Saving changes to a protected file needs it unlocked first.');

  const field = dialog.getByLabel('Password');
  await expect(field).toBeFocused();
  await expectAccessible(page, 'the password dialog');
  await field.fill('guess');
  await dialog.getByRole('button', { name: 'Open' }).click();
  await expect(
    dialog.getByText('That password did not open the file. Check it and try again.'),
  ).toBeVisible();
  await expect(field).toHaveValue('');

  await field.fill('open sesame');
  await field.press('Enter');
  await expect(dialog).toBeHidden();
  await expect(cells(page)).toHaveCount(3);
  await expect(page.locator('[data-thumb="ready"]')).toHaveCount(3);

  await expect(page.getByText('sealed.pdf is password protected.')).toBeVisible();
  await expect(button(page, 'Make PDF')).toBeDisabled();
  await expect(page.getByText('A protected file is in the way.')).toBeVisible();
  // No page promises an unlocking tool the site does not have.
  await expect(page.getByRole('main').getByRole('link', { name: /unlock/i })).toHaveCount(0);

  // With its pages deleted, the rest can be saved.
  await addPdfs(page, { name: 'open.pdf', buffer: await makeBook(2) });
  await expect(cells(page)).toHaveCount(5);
  await page.getByRole('button', { name: 'sealed.pdf, 3 pages' }).click();
  await button(page, 'Delete').click();
  await expect(button(page, 'Make PDF')).toBeEnabled();
  const download = await make(page, 'Make PDF', 'open-organized.pdf');
  const saved = await savedFile(page, () => download.click());
  expect(await bookOrder(saved.bytes)).toEqual([1, 2]);
});

test('a protected file can be skipped, and one that only restricts editing opens without asking', async ({
  page,
}) => {
  await openTool(page, TOOL);
  await addPdfs(page, {
    name: 'sealed.pdf',
    buffer: makeProtectedPdf(2, { userPassword: 'secret' }),
  });
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await dialog.getByRole('button', { name: 'Skip this file' }).click();
  await expect(dialog).toBeHidden();
  await expect(await emptyDropArea(page)).toBeVisible();

  await addPdfs(page, {
    name: 'limited.pdf',
    buffer: makeProtectedPdf(2, { ownerPassword: 'owner' }),
  });
  await expect(cells(page)).toHaveCount(2);
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByText('limited.pdf is encrypted to restrict editing.')).toBeVisible();
  await expect(button(page, 'Make PDF')).toBeDisabled();
});

test('a page that cannot be drawn is labelled and can still be moved and deleted', async ({
  page,
}) => {
  // Stands in for a browser that has run out of canvas memory: it hands back no context.
  await page.addInitScript(() => {
    const real = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (
      this: HTMLCanvasElement,
      ...rest: unknown[]
    ) {
      if (this.closest('[data-page-id]')) return null;
      return (real as (...all: unknown[]) => unknown).apply(this, rest);
    } as typeof real;
  });
  await openWithPdfs(page, TOOL, [{ name: 'book.pdf', buffer: await makeBook(3) }], 3);
  await expect(page.locator('[data-thumb="failed"]')).toHaveCount(3);
  await expect(cells(page).first().locator('[data-label="No preview"]')).toBeVisible();
  await expect(cells(page).first()).toHaveAccessibleName('Page 1 of 3, no preview');

  await cells(page).first().focus();
  await page.keyboard.press('m');
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Enter');
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Delete');
  expect(await captions(page)).toEqual(['1 · was 2', '2 · was 1', 'Deleted · was 3']);

  const download = await make(page, 'Make PDF', 'book-organized.pdf');
  const saved = await savedFile(page, () => download.click());
  expect(await bookOrder(saved.bytes)).toEqual([2, 1]);
});

test('copies count towards the 5,000 pages a grid holds', async ({ page }, testInfo) => {
  // The count is arithmetic, the same in every engine; five thousand cells are slow to lay out.
  test.skip(testInfo.project.name !== 'desktop-light', 'one engine is enough');
  test.slow();
  await openWithPdfs(page, TOOL, [{ name: 'book.pdf', buffer: await makeBook(2000) }], 2000);
  await button(page, 'Select all pages').click();
  await button(page, 'Duplicate').click();
  await expect(cells(page)).toHaveCount(4000);

  await addPdfs(page, { name: 'annex.pdf', buffer: await makeBook(1500, 500) });
  await expect(page.getByRole('main').getByRole('alert')).toContainText(
    'That would be more than 5,000 pages in one grid.',
  );
  await expect(cells(page)).toHaveCount(4000);
});

test('a 1,000-page file opens at once and scrolls smoothly', async ({ page }) => {
  test.slow();
  const book = await makeBook(1000);
  await openTool(page, TOOL);

  /**
   * Scrolls from the top to the element `last`, about a screen at a time, and says how long
   * the main thread was ever busy while it did (`tasks`) and how far apart the frames came
   * (`frames`), all in milliseconds.
   *
   * It all happens in the page, in one call: a call from here per step would have the test
   * runner walk a thousand cells for its trace at every step, and that would be the longest
   * task in the scroll. A task is measured by a timer that asks to run again at once: however
   * late it runs, the main thread was doing something else for that long. Time spent inside
   * this test's own `scrollTo` is taken out: a person's scroll happens on the compositor, a
   * script's has to wait for it.
   */
  const scrollThrough = (last: string): Promise<{ tasks: number[]; frames: number[] }> =>
    page.evaluate(async (selector) => {
      const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
      window.scrollTo(0, 0);
      await pause(200);
      const end =
        window.scrollY + (document.querySelector(selector)?.getBoundingClientRect().top ?? 0);
      const steps = Math.min(240, Math.ceil(end / window.innerHeight));
      const tasks: number[] = [];
      const frames: number[] = [];
      let running = true;
      let frameAt = performance.now();
      const frame = (now: number): void => {
        frames.push(now - frameAt);
        frameAt = now;
        if (running) requestAnimationFrame(frame);
      };
      requestAnimationFrame(frame);
      let beatAt = performance.now();
      let own = 0;
      const beat = (): void => {
        const now = performance.now();
        tasks.push(Math.max(0, now - beatAt - own));
        own = 0;
        beatAt = now;
        if (running) setTimeout(beat, 0);
      };
      setTimeout(beat, 0);
      for (let step = 1; step <= steps; step += 1) {
        const before = performance.now();
        window.scrollTo(0, (end * step) / steps);
        own += performance.now() - before;
        await pause(40);
      }
      // What the last step set off counts too.
      await pause(300);
      running = false;
      return { tasks: tasks.slice(1), frames: frames.slice(1) };
    }, last);
  const slowIn = (all: number[]): number => all.filter((ms) => ms > 100).length;
  const worstOf = (all: number[]): number => Math.max(0, ...all);

  // First, what this machine does right now with a page that is nothing but tall: the yardstick
  // for the grid. Other suites share the machine, and a browser that is being starved stalls
  // whatever it is scrolling.
  await page.evaluate(() => {
    const spacer = document.createElement('div');
    spacer.dataset.spacer = '';
    spacer.style.height = '40000px';
    const end = document.createElement('div');
    end.dataset.spacerEnd = '';
    document.body.append(spacer, end);
  });
  const plain = await scrollThrough('[data-spacer-end]');
  await page.evaluate(() => {
    document.querySelector('[data-spacer]')?.remove();
    document.querySelector('[data-spacer-end]')?.remove();
    window.scrollTo(0, 0);
  });

  const opened = Date.now();
  await addPdfs(page, { name: 'thousand.pdf', buffer: book });
  await expect(cells(page)).toHaveCount(1000, { timeout: 30_000 });
  const laidOut = Date.now() - opened;
  await expect(page.locator('[data-thumb="ready"]').first()).toBeVisible({ timeout: 30_000 });
  const firstThumbnail = Date.now() - opened;

  // Only what is near the screen is drawn.
  const drawnAtStart = await page.locator('[data-thumb="ready"]').count();
  expect(drawnAtStart).toBeLessThan(200);

  // A main thread that is busy for half a second is a freeze a person feels, and so is a
  // scroll in which it is busy for over 100 ms more than a few times. Those are the limits on
  // a machine that scrolls a plain page cleanly; where the plain page itself stalls, the grid
  // may stall three times as much, and no more. A pass over the limit is measured once more:
  // slowness of the grid's own making happens again, a stall of the machine's does not.
  //
  // Frame times are printed and not judged. The browsers under test draw with a software
  // renderer, so on a machine that is busy with other suites a frame waits for that renderer
  // however little the page asks of it.
  const limits = {
    worst: Math.max(500, worstOf(plain.tasks) * 3),
    slow: Math.max(8, slowIn(plain.tasks) * 3 + 3),
  };
  let scroll = await scrollThrough('[data-page-id="p999"]');
  if (worstOf(scroll.tasks) >= limits.worst || slowIn(scroll.tasks) >= limits.slow) {
    scroll = await scrollThrough('[data-page-id="p999"]');
  }
  const worst = worstOf(scroll.tasks);
  const slow = slowIn(scroll.tasks);

  // The last pages are drawn where the scrolling stopped, and the first ones have been let go.
  await expect(cells(page).nth(999)).toHaveAttribute('data-thumb', 'ready', { timeout: 30_000 });
  const holding = () =>
    page
      .locator('[data-page-id] canvas')
      .evaluateAll((all) => all.filter((canvas) => (canvas as HTMLCanvasElement).width > 0).length);
  // A canvas is emptied at the start of a frame, so the count settles a moment after the scroll.
  await expect.poll(holding).toBeLessThan(250);
  const held = await holding();
  expect(
    await cells(page)
      .first()
      .locator('canvas')
      .evaluate((canvas) => (canvas as HTMLCanvasElement).width),
  ).toBe(0);

  const said = (all: { tasks: number[]; frames: number[] }): string =>
    `longest task ${Math.round(worstOf(all.tasks))} ms, ${slowIn(all.tasks)} over 100 ms ` +
    `(${all.frames.length} frames, longest ${Math.round(worstOf(all.frames))} ms, ${slowIn(all.frames)} over 100 ms)`;
  console.log(
    `1,000 pages (${test.info().project.name}): laid out in ${laidOut} ms, first thumbnail after ${firstThumbnail} ms, ` +
      `${held} thumbnails held; while scrolling: ${said(scroll)}; a plain page on this machine: ${said(plain)}`,
  );
  // Software-rendered 3x DPR WebKit on 2-core CI runners takes ~17-19 s for the first 1,000-page
  // thumbnail; keep tighter local limits while giving CI realistic headroom.
  expect(laidOut, 'time until every page has its place').toBeLessThan(
    process.env.CI ? 15_000 : 10_000,
  );
  expect(firstThumbnail, 'time to the first thumbnail').toBeLessThan(
    process.env.CI ? 25_000 : 15_000,
  );
  // A quiet run shows no task over 50 ms (see the line printed).
  expect(worst, 'longest task while scrolling').toBeLessThan(limits.worst);
  expect(slow, 'tasks over 100 ms while scrolling').toBeLessThan(limits.slow);
});

test('fits a 360-pixel screen in two columns, with targets a thumb can hit', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await openWithPdfs(page, TOOL, [{ name: 'book.pdf', buffer: await makeBook(5) }], 5);
  expect(await columns(page)).toBe(2);
  await cells(page).nth(1).click();
  await expectNoSidewaysScroll(page, 'the organizer at 360 pixels');
  // The action bar stays at the bottom of the screen while the grid scrolls under it.
  const bar = page.getByRole('group', { name: 'Page actions' });
  await cells(page).nth(0).scrollIntoViewIfNeeded();
  const box = await bar.boundingBox();
  expect(box && box.y + box.height).toBeGreaterThan(740 - 4);
  expect(box && box.y + box.height).toBeLessThanOrEqual(740 + 1);
  if (await page.evaluate(() => window.matchMedia('(pointer: coarse)').matches)) {
    for (const name of ['Rotate right', 'Delete', 'Undo']) {
      const size = await button(page, name).boundingBox();
      expect(size?.height, `${name} is tall enough to tap`).toBeGreaterThanOrEqual(44);
      expect(size?.width, `${name} is wide enough to tap`).toBeGreaterThanOrEqual(44);
    }
  }
});

test('thumbnail size changes the columns and redraws the pages', async ({ page }) => {
  await openWithPdfs(page, TOOL, [{ name: 'book.pdf', buffer: await makeBook(6) }], 6);
  const large = page.getByText('Large', { exact: true });
  // Phones always show two columns; the control is for screens with room to choose.
  test.skip(!(await large.isVisible()), 'no size control at this width');
  await expect(cells(page).first()).toHaveAttribute('data-thumb', 'ready');
  const medium = await columns(page);
  const before = await cells(page)
    .first()
    .locator('canvas')
    .evaluate((canvas) => (canvas as HTMLCanvasElement).width);
  await large.click();
  await expect.poll(() => columns(page)).toBeLessThan(medium);
  await expect
    .poll(() =>
      cells(page)
        .first()
        .locator('canvas')
        .evaluate((canvas) => (canvas as HTMLCanvasElement).width),
    )
    .toBeGreaterThan(before);
  await expect(cells(page).first()).toHaveAttribute('data-thumb', 'ready');
  await page.getByText('Small', { exact: true }).click();
  await expect.poll(() => columns(page)).toBeGreaterThan(medium);
});

test('neighbours make room for a dragged page, unless motion is unwelcome', async ({ page }) => {
  await openWithPdfs(page, TOOL, [{ name: 'book.pdf', buffer: await makeBook(4) }], 4);
  const leaning = () =>
    cells(page).evaluateAll(
      (all) => all.filter((cell) => (cell as HTMLElement).style.translate).length,
    );
  const hover = async () => {
    const start = await centre(page, 0);
    const over = await cells(page).nth(1).boundingBox();
    if (!over) throw new Error('the second page is not on screen');
    await page.mouse.move(start.x, start.y);
    await page.mouse.down();
    await page.mouse.move(start.x + 10, start.y + 10, { steps: 2 });
    await page.mouse.move(over.x + over.width * 0.8, over.y + over.height / 2, { steps: 4 });
    await expect(page.locator('[data-drop-marker]')).toBeVisible();
  };
  await hover();
  expect(await leaning()).toBeGreaterThan(0);
  await page.keyboard.press('Escape');
  await page.mouse.up();
  expect(await leaning()).toBe(0);

  await page.emulateMedia({ reducedMotion: 'reduce' });
  await hover();
  expect(await leaning()).toBe(0);
  await page.mouse.up();
  expect(await shownOrder(page)).toEqual([2, 1, 3, 4]);
});
