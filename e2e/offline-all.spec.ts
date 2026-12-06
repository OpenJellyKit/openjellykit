import { expect, test } from '@playwright/test';
import { e2eBaseUrl } from '../scripts/lib/e2e-port.mjs';
import {
  createReusablePageTest,
  goOffline,
  pageSavedForOffline,
  savedForOffline,
  toolReady,
  toolsUnderTest,
  watchPage,
} from './support';

/*
 * The offline check for every route: open it, wait until the service worker
 * reports it saved, cut the connection, reload, and require the page (and on
 * a tool route, the tool) to load from saved copies alone with nothing failing.
 *
 * Tool routes come from the built search index, so new tools are covered
 * automatically; `pnpm e2e:affected` narrows them to the routes a change can
 * affect. It is its own Playwright project (`pnpm e2e:offline`) and
 * shards like any other: `pnpm e2e:offline --shard=1/4`.
 *
 * What this proves for a tool is that its page and all of its code are
 * available offline after one visit. It does not run the tool: engines that a
 * tool downloads on first run are covered, with real work, in offline.spec.ts.
 */

// One worker-scoped BrowserContext + Page is reused across routes. Between routes the fixture
// clears web storage, navigates to about:blank, brings the context back online and removes the
// site's service worker and everything stored for it, so every route is a first visit as it was in
// a fresh context. A worker left installed would answer the next route's first visit and save each
// chunk as the page loaded it, hiding a chunk missing from the list the page's HTML gives it.
const offlineTest = createReusablePageTest({
  reset: async (page, context) => {
    await context.setOffline(false);
    await expect.poll(() => page.evaluate(() => navigator.onLine)).toBe(true);
    const cdp = await context.newCDPSession(page);
    try {
      await cdp.send('Storage.clearDataForOrigin', {
        origin: new URL(e2eBaseUrl()).origin,
        storageTypes: 'all',
      });
    } finally {
      await cdp.detach();
    }
  },
});

const CATEGORIES = [
  'pdf',
  'image',
  'media',
  'code',
  'data',
  'text',
  'design',
  'calc',
  'security',
  'business',
  'social',
  'files',
];
const OTHER_PAGES = [
  '/',
  '/favorites/',
  '/recent/',
  '/settings/',
  '/privacy/',
  '/about/',
  '/terms/',
  '/contact/',
  '/methodology/',
  '/verify/',
  '/offline/',
  ...CATEGORIES.map((id) => `/${id}/`),
];

for (const path of OTHER_PAGES) {
  offlineTest(`page ${path} reloads offline`, async ({ reusedPage: page }) => {
    const watch = watchPage(page);
    try {
      await page.goto(path);
      const title = await page.locator('h1').innerText();
      await pageSavedForOffline(page);

      await goOffline(page);
      const response = await page.reload();
      expect(response?.fromServiceWorker(), 'served by the service worker').toBe(true);
      await expect(page.locator('h1')).toHaveText(title);
      await expect(page.locator('[data-offline-strip="offline"]')).toBeVisible();
      watch.assertClean(`${path}, offline`);
    } finally {
      watch.dispose();
    }
  });
}

test.describe.serial('a reused context starts each route as a first visit', () => {
  offlineTest('an earlier route installs the service worker', async ({ reusedPage: page }) => {
    await page.goto('/about/');
    await pageSavedForOffline(page);
  });

  // An earlier route's worker would answer this visit and save every chunk the page loads as it
  // loads it, so a tool whose page does not name a chunk it needs would still pass offline.
  offlineTest(
    'a later route is not answered by the worker an earlier route installed',
    async ({ reusedPage: page }) => {
      const response = await page.goto('/privacy/');
      expect(response?.fromServiceWorker(), 'answered by a worker left by another route').toBe(
        false,
      );
    },
  );
});

offlineTest(
  'uncached route falls back to offline page in reused context',
  async ({ reusedPage: page }) => {
    const watch = watchPage(page);
    try {
      await page.goto('/code/json-formatter/');
      await toolReady(page);
      expect(['ready', 'engine']).toContain(await savedForOffline(page));

      // Evict this route's saved HTML from the service worker cache before going offline.
      const removed = await page.evaluate(async () => {
        const cache = await caches.open('offline-pages-v1');
        return cache.delete('/code/json-formatter/');
      });
      expect(removed).toBe(true);

      await goOffline(page);
      const response = await page.reload();
      expect(response?.fromServiceWorker(), 'fallback served by the service worker').toBe(true);
      await expect(page.locator('[data-tool="code/json-formatter"]')).toHaveCount(0);
      await expect(page.locator('h1')).not.toHaveText('JSON Formatter');
    } finally {
      watch.dispose();
    }
  },
);

for (const tool of toolsUnderTest()) {
  offlineTest(`tool ${tool.id} reloads offline`, async ({ reusedPage: page }) => {
    const watch = watchPage(page);
    try {
      await page.goto(`/${tool.id}/`);
      await toolReady(page);
      const state = await savedForOffline(page);
      expect(['ready', 'engine']).toContain(state);

      await goOffline(page);
      const response = await page.reload();
      expect(response?.fromServiceWorker(), 'served by the service worker').toBe(true);
      await expect(page.locator('h1')).toHaveText(tool.title);
      await toolReady(page);
      await expect(page.locator(`[data-tool="${tool.id}"]`)).not.toBeEmpty();
      await expect(page.locator('[data-offline-strip="offline"]')).toBeVisible();
      // Still reported as saved when asked again with no connection.
      await expect(page.locator('[data-offline-fact]')).toHaveAttribute('data-offline-fact', state);
      watch.assertClean(`${tool.id}, offline`);
    } finally {
      watch.dispose();
    }
  });
}
