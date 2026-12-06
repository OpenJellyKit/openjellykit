import type { Page } from '@playwright/test';
import { expect, openTool, test, watchPage } from '@e2e/support';

/*
 * The page once built all 68 entries at load, about 975 elements against some 460 for a typical
 * tool, and the accessibility scan crashed Firefox on it in CI. Each task is now a collapsed
 * section with the first one open, so the page starts small; these tests prove it does, and
 * that nothing became harder to reach: search, the task filter, the keyboard and touch.
 */

const tool = (page: Page) => page.getByRole('region', { name: 'Git Command Reference' });
const sections = (page: Page) => tool(page).locator('details');
const section = (page: Page, task: string) =>
  sections(page).filter({ has: page.getByRole('heading', { name: task, exact: true }) });
const entries = (page: Page) => tool(page).getByRole('listitem');

test('starts with only the first task open, and a page of ordinary size', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'code/git-command-reference');
  await expect(page.getByRole('status').filter({ hasText: '68 commands' })).toBeVisible();
  await expect(sections(page)).toHaveCount(9);
  const first = section(page, 'Start a repository');
  await expect(first).toHaveAttribute('open', '');
  await expect(sections(page).and(page.locator('[open]'))).toHaveCount(1);
  // Only the open section's entries are built.
  const shown = await first.getByRole('listitem').count();
  expect(shown).toBeGreaterThan(0);
  await expect(entries(page)).toHaveCount(shown);
  // A closed section still says how much it holds.
  await expect(section(page, 'Undo mistakes').locator('summary')).toContainText(/\d+ commands/);
  const nodes = await page.evaluate(() => document.querySelectorAll('*').length);
  expect(nodes, 'elements on the page at load').toBeLessThan(700);
  watch.assertClean();
});

test('a search opens every task with a match, and clearing it restores the list', async ({
  page,
}) => {
  const watch = watchPage(page);
  await openTool(page, 'code/git-command-reference');
  const search = page.getByRole('searchbox', { name: 'Search commands' });
  // Both matches are in sections that start closed.
  await search.fill('stash pop');
  await expect(entries(page)).toHaveCount(1);
  await expect(page.getByText('git stash pop', { exact: true })).toBeVisible();
  await search.fill('reflog');
  await expect(section(page, 'Undo mistakes')).toHaveAttribute('open', '');
  await expect(page.getByText(/find its hash with git reflog/)).toBeVisible();
  await search.fill('');
  await expect(page.getByRole('status').filter({ hasText: '68 commands' })).toBeVisible();
  await expect(sections(page).and(page.locator('[open]'))).toHaveCount(1);
  watch.assertClean();
});

test('choosing a task shows it open', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'code/git-command-reference');
  await page.getByRole('combobox', { name: 'Task' }).selectOption({ label: 'Put work aside' });
  await expect(sections(page)).toHaveCount(1);
  await expect(section(page, 'Put work aside')).toHaveAttribute('open', '');
  await expect(page.getByText('git stash pop', { exact: true })).toBeVisible();
  watch.assertClean();
});

test('a section opens and closes from the keyboard', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'code/git-command-reference');
  const undo = section(page, 'Undo mistakes');
  const summary = undo.locator('summary');
  await summary.focus();
  await expect(summary).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(undo).toHaveAttribute('open', '');
  await expect(undo.getByText('git reflog', { exact: false }).first()).toBeVisible();
  // The entries are reachable with Tab, starting from the section's own copy buttons.
  await page.keyboard.press('Tab');
  await expect(undo.getByRole('button', { name: /^Copy git / }).first()).toBeFocused();
  await summary.focus();
  await page.keyboard.press('Space');
  await expect(undo).not.toHaveAttribute('open', '');
  await expect(undo.getByRole('listitem')).toHaveCount(0);
  watch.assertClean();
});

test('a section opens with a tap or a click, and stays as left while the list is the same', async ({
  page,
  hasTouch,
}) => {
  const watch = watchPage(page);
  await openTool(page, 'code/git-command-reference');
  const tags = section(page, 'Tags and releases');
  const first = section(page, 'Start a repository');
  const press = (target: typeof tags) =>
    hasTouch ? target.locator('summary').tap() : target.locator('summary').click();
  await press(tags);
  await expect(tags).toHaveAttribute('open', '');
  await expect(tags.getByRole('listitem').first()).toBeVisible();
  await press(first);
  await expect(first).not.toHaveAttribute('open', '');
  await expect(first.getByRole('listitem')).toHaveCount(0);
  await expect(tags).toHaveAttribute('open', '');
  watch.assertClean();
});
