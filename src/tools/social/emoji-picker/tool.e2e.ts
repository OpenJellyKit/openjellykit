import {
  expect,
  expectAccessible,
  expectNoSidewaysScroll,
  goOffline,
  openTool,
  pageSavedForOffline,
  test,
} from '@e2e/support';

test('searches by a plural, chooses an emoji and shows its codes', async ({ page }) => {
  await openTool(page, 'social/emoji-picker');
  await page.getByRole('textbox', { name: 'Search emoji' }).fill('cats');
  const grid = page.getByRole('listbox');
  await expect(grid).toBeVisible();
  await grid.getByRole('option', { name: /^cat face/ }).click();
  await expect(page.getByText('U+1F431', { exact: true })).toBeVisible();
  await expect(page.getByText('&#x1F431;', { exact: true })).toBeVisible();
  await expect(page.getByText('cat_face', { exact: true })).toBeVisible();
});

test('says when nothing matches', async ({ page }) => {
  await openTool(page, 'social/emoji-picker');
  await page.getByRole('textbox', { name: 'Search emoji' }).fill('zzqxj');
  await expect(page.getByText('No emoji match “zzqxj”', { exact: false }).first()).toBeVisible();
  await expect(page.getByRole('listbox')).toHaveCount(0);
});

test('moves through a group with the keyboard and chooses with Enter', async ({ page }) => {
  await openTool(page, 'social/emoji-picker');
  await page.getByRole('button', { name: /Smileys and emotion/ }).click();
  const grid = page.getByRole('listbox');
  const first = grid.getByRole('option').first();
  await first.focus();
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Enter');
  await expect(grid.getByRole('option', { selected: true })).toHaveAccessibleName(
    /^grinning face with big eyes/,
  );
  await expect(page.getByText('U+1F603', { exact: true })).toBeVisible();
  // Only one emoji in the grid is a tab stop.
  await expect(grid.locator('[tabindex="0"]')).toHaveCount(1);
});

test('applies a skin tone and collects emoji into a text', async ({ page }) => {
  await openTool(page, 'social/emoji-picker');
  await page.getByLabel('Skin tone', { exact: true }).selectOption('medium');
  await page.getByRole('textbox', { name: 'Search emoji' }).fill('waving hand');
  await page
    .getByRole('listbox')
    .getByRole('option', { name: /^waving hand/ })
    .click();
  await expect(page.getByText('U+1F44B U+1F3FD', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Add to text' }).click();
  await page.getByRole('button', { name: 'Add to text' }).click();
  await expect(page.getByRole('textbox', { name: 'Your text' })).toHaveValue('👋🏽👋🏽');
});

test('passes the accessibility scan with the list loaded and an emoji chosen', async ({ page }) => {
  await openTool(page, 'social/emoji-picker');
  await page.getByRole('button', { name: /People and body/ }).click();
  const grid = page.getByRole('listbox');
  await expect(grid.getByRole('option').first()).toBeVisible();
  await grid.getByRole('option', { name: /^waving hand/ }).click();
  await expect(page.getByText('U+1F44B', { exact: true })).toBeVisible();
  await expectAccessible(page, 'emoji list loaded');
  await expectNoSidewaysScroll(page, 'emoji list loaded');
});

// Offline needs Chromium to cut the service worker's own requests (see goOffline).
test('loads the list offline once the page has been opened', async ({ page, browserName }) => {
  test.skip(
    browserName !== 'chromium',
    'goOffline needs Chromium: only there can a test empty the HTTP cache and cut the service worker off',
  );
  await page.goto('/social/emoji-picker/');
  await pageSavedForOffline(page);
  await goOffline(page);
  await page.reload();
  await expect(page.locator('[data-tool-ready]')).toBeAttached({ timeout: 30_000 });
  await page.getByRole('textbox', { name: 'Search emoji' }).fill('cat');
  await expect(page.getByRole('listbox').getByRole('option', { name: /^cat face/ })).toBeVisible();
});

test.describe('without the service worker', () => {
  test.use({ serviceWorkers: 'block' });

  test('says in words when the list cannot load, and loads it on the next try', async ({
    page,
    watch,
  }) => {
    await openTool(page, 'social/emoji-picker');
    watch.allow(/request failed: .*\.js /, 'the test cuts the download of the emoji list');
    // Measured: Chromium (desktop-light, phone-dark) prints this line once for each aborted
    // request of the list's chunk (twice per run, the loader tries again); WebKit and Firefox
    // print no console error for it. The checks at the end tie every such line to an aborted URL.
    watch.allow(
      /^console error: Failed to load resource: net::ERR_FAILED$/,
      'Chromium reports each aborted request of the emoji list',
    );
    const aborted = new Set<string>();
    const consoleErrors: { text: string; url: string }[] = [];
    page.on('console', (message) => {
      if (message.type() === 'error') {
        consoleErrors.push({ text: message.text(), url: message.location().url });
      }
    });
    await page.route(/\.js(\?.*)?$/, (route) => {
      aborted.add(route.request().url());
      return route.abort();
    });
    await page.getByRole('button', { name: /Smileys and emotion/ }).click();
    await expect(
      page.getByText('The emoji list could not be loaded', { exact: false }),
    ).toBeVisible();
    await page.unroute(/\.js(\?.*)?$/);
    await page.getByRole('button', { name: /Animals and nature/ }).click();
    await expect(page.getByRole('listbox').getByRole('option').first()).toBeVisible();
    for (const error of consoleErrors) {
      expect(error.text).toBe('Failed to load resource: net::ERR_FAILED');
      expect([...aborted]).toContain(error.url);
    }
  });
});

test('says so when the browser will not let the page read a canvas', async ({ page }) => {
  await page.addInitScript(() => {
    CanvasRenderingContext2D.prototype.getImageData = () => {
      throw new DOMException('Reading the canvas is blocked', 'SecurityError');
    };
  });
  await openTool(page, 'social/emoji-picker');
  await page.getByRole('button', { name: /Food and drink/ }).click();
  await expect(page.getByRole('listbox').getByRole('option').first()).toBeVisible();
  await expect(
    page.getByText('This browser would not let the page measure', { exact: false }),
  ).toBeVisible();
  // Nothing is marked as missing when nothing could be measured.
  await expect(page.locator('[data-missing]')).toHaveCount(0);
});
