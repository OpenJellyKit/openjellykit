/**
 * Search that always answers: "X to Y", the "not here yet" row, closest
 * matches with a way out, "Show N more" in place, and no query leaving the
 * page. Runs in every browser project, with touch where the device has it.
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { categories } from '../src/content/categories';
import { notYetEntries } from '../src/content/not-yet';
import { popularToolIds } from '../src/content/popular';
import { synonymGroups } from '../src/content/synonyms';
import { createSearchContext, searchView, type SearchIndexFile } from '../src/site/search-answer';
import { watchPage } from './support';

type Phrase = { q: string; top5?: string[]; notYet?: string };

const phrases = (
  JSON.parse(readFileSync(path.join(import.meta.dirname, 'search-phrases.json'), 'utf8')) as {
    phrases: Phrase[];
  }
).phrases;

const homeSearch = (page: Page) => page.getByRole('combobox', { name: /Search \d+ tools/ });
const homeList = (page: Page) => page.getByRole('listbox', { name: 'Matching tools' });

/** Taps on a touch screen, clicks with a mouse. */
async function press(locator: Locator, touch: boolean) {
  if (touch) await locator.tap();
  else await locator.click();
}

async function openPalette(page: Page, touch: boolean) {
  await page.goto('/about/');
  await press(page.getByRole('banner').getByRole('button', { name: /Search tools/ }), touch);
  const dialog = page.getByRole('dialog', { name: 'Search tools' });
  await expect(dialog.getByRole('combobox')).toBeFocused();
  return dialog;
}

test.describe('search that always answers', () => {
  test('the built index passes the phrase table', async ({ request }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-light', 'The same in every browser: run once.');
    const response = await request.get('/search-index.json');
    expect(response.ok()).toBe(true);
    const context = createSearchContext((await response.json()) as SearchIndexFile, {
      synonymGroups,
      popularity: popularToolIds,
      notYet: notYetEntries,
      categories,
    });
    const failures: string[] = [];
    for (const { q, top5, notYet } of phrases) {
      const view = searchView(context, q, false);
      const tools = view.rows.flatMap((row) => (row.type === 'tool' ? [row.id] : [])).slice(0, 5);
      const missing = (top5 ?? []).filter((id) => !tools.includes(id));
      const first = view.rows[0];
      const notYetShown = first?.type === 'not-yet' ? first.entry.key : undefined;
      if (missing.length > 0 || (notYet && notYetShown !== notYet)) {
        failures.push(`${q}: got ${tools.join(', ')}${notYet ? ` / not yet: ${notYetShown}` : ''}`);
      }
    }
    expect(failures).toEqual([]);
  });

  test('"remove background" says what is missing and offers the closest tool', async ({
    page,
    hasTouch,
  }) => {
    await page.goto('/');
    const search = homeSearch(page);
    await press(search, hasTouch);
    await search.fill('remove background');
    const options = homeList(page).getByRole('option');
    await expect(options.first()).toContainText('Not here yet: AI background removal');
    await expect(options.first()).toContainText('Closest: Remove Solid Background');
    await expect(
      homeList(page).getByRole('option', { name: /^Remove Solid Background/ }),
    ).toBeVisible();
    await search.press('Enter');
    await expect(page).toHaveURL(/\/image\/remove-solid-background\/$/);
  });

  test('a category word pins the category and its most used tools follow', async ({
    page,
    hasTouch,
  }) => {
    const dialog = await openPalette(page, hasTouch);
    await dialog.getByRole('combobox').fill('pdf');
    const options = dialog.getByRole('option');
    await expect(options.first()).toContainText(/All \d+ tools in PDF & Documents/);
    await expect(options.nth(1)).toContainText('Merge PDF');
    await expect(dialog.getByRole('option', { name: /^Show \d+ more/ })).toBeVisible();
  });

  test('a category answer with no tool rows is not announced as no results', async ({
    page,
    hasTouch,
  }) => {
    const dialog = await openPalette(page, hasTouch);
    await dialog.getByRole('combobox').fill('developer tools');
    await expect(dialog.getByRole('option')).toHaveCount(1);
    await expect(dialog.getByRole('option').first()).toContainText(/All \d+ tools in/);
    await expect(dialog.getByRole('status').filter({ hasText: /^1 result$/ })).toHaveCount(1);
  });

  test('a long pasted address in the notice wraps instead of widening the list', async ({
    page,
    hasTouch,
  }) => {
    const dialog = await openPalette(page, hasTouch);
    await dialog.getByRole('combobox').fill(`merge pdf https://example.com/${'a'.repeat(300)}`);
    const notice = dialog.getByText(/^Nothing matches all of/).first();
    await expect(notice).toBeVisible();
    const widths = await notice.evaluate((element) => ({
      scroll: element.scrollWidth,
      client: element.clientWidth,
    }));
    expect(widths.scroll).toBeLessThanOrEqual(widths.client);
  });

  test('"Show N more" opens the rest in place from the keyboard', async ({ page, hasTouch }) => {
    const dialog = await openPalette(page, hasTouch);
    const input = dialog.getByRole('combobox');
    await input.fill('pdf');
    const more = dialog.getByRole('option', { name: /^Show \d+ more/ });
    await expect(more).toBeVisible();
    const before = await dialog.getByRole('option').count();
    const extra = Number(/Show (\d+) more/.exec((await more.textContent()) ?? '')?.[1]);

    await input.press('End');
    await expect(more).toHaveAttribute('aria-selected', 'true');
    await input.press('Enter');

    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole('option')).toHaveCount(before - 1 + extra);
    await expect(more).toHaveCount(0);
    // The highlight stays where "Show more" was: on the first tool it revealed.
    const selected = dialog.locator('[role="option"][aria-selected="true"]');
    await expect(selected).not.toContainText(/Show \d+ more/);
    await expect(input).toHaveAttribute(
      'aria-activedescendant',
      (await selected.getAttribute('id'))!,
    );
  });

  test('"Show N more" opens the rest in place by touch or click', async ({ page, hasTouch }) => {
    await page.goto('/');
    const search = homeSearch(page);
    await press(search, hasTouch);
    await search.fill('image');
    const more = homeList(page).getByRole('option', { name: /^Show \d+ more/ });
    await expect(more).toBeVisible();
    const before = await homeList(page).getByRole('option').count();
    await press(more, hasTouch);
    await expect(more).toHaveCount(0);
    expect(await homeList(page).getByRole('option').count()).toBeGreaterThan(before);
    await expect(search).toBeFocused();
  });

  test('a search that misses a word ends with closest matches and a way out', async ({
    page,
    hasTouch,
  }) => {
    const dialog = await openPalette(page, hasTouch);
    await dialog.getByRole('combobox').fill('merge pdf qwzx');
    const notice = 'Nothing matches all of “merge pdf qwzx”.';
    // Shown above the results, and said by the live region.
    await expect(dialog.getByText(notice).first()).toBeVisible();
    await expect(dialog.getByRole('status').filter({ hasText: notice })).toHaveCount(1);
    const first = dialog.getByRole('option').first();
    await expect(first).toContainText('Merge PDF');
    // The option sits in a group named by its heading, which is read out on entering it.
    await expect(
      dialog.getByRole('group', { name: 'Closest matches' }).getByRole('option').first(),
    ).toContainText('Merge PDF');
    await expect(
      dialog.getByRole('option', { name: /All \d+ tools in PDF & Documents/ }),
    ).toBeVisible();

    await press(dialog.getByRole('option', { name: /^Browse all categories/ }), hasTouch);
    await expect(page).toHaveURL(/\/#categories-heading$/);
    await expect(page.getByRole('heading', { name: /categor/i }).first()).toBeVisible();
  });

  test('"not here yet" is an option like the others and opens the closest tool', async ({
    page,
    hasTouch,
  }) => {
    const dialog = await openPalette(page, hasTouch);
    const input = dialog.getByRole('combobox');
    await input.fill('speech to text');
    const first = dialog.getByRole('option').first();
    await expect(first).toContainText('Not here yet: Speech to text');
    await expect(first).toContainText('Closest: Voice Recorder');
    await expect(first).toHaveAttribute('aria-selected', 'true');
    await input.press('Enter');
    await expect(page).toHaveURL(/\/media\/voice-recorder\/$/);
  });

  test('nothing typed into search leaves the page or is stored', async ({ page, hasTouch }) => {
    const watch = watchPage(page);
    const requests: string[] = [];
    page.on('request', (request) => requests.push(request.url()));
    await page.goto('/');
    const search = homeSearch(page);
    await press(search, hasTouch);
    const query = 'secretquerywordxyz to pdf';
    await search.pressSequentially(query);
    await expect(page.getByText(/Nothing matches/).first()).toBeVisible();

    expect(requests.filter((url) => url.includes('secretquerywordxyz'))).toEqual([]);
    expect(page.url()).not.toContain('secretquerywordxyz');
    const stored = await page.evaluate(() => {
      const dump = (storage: Storage) =>
        Array.from({ length: storage.length }, (_, index) => {
          const key = storage.key(index) ?? '';
          return `${key}=${storage.getItem(key) ?? ''}`;
        }).join('\n');
      return dump(localStorage) + dump(sessionStorage) + document.cookie;
    });
    expect(stored).not.toContain('secretquerywordxyz');
    watch.assertClean('searching');
  });
});
