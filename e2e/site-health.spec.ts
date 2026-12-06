import { expect, test, type Locator, type Page } from '@playwright/test';
import { expectAccessible, expectNoSidewaysScroll, watchPage } from './support';

/*
 * The pages and signals a visitor and a search engine use to judge the site: the trust pages
 * (terms, contact, methodology) reached from every footer, the overview table on the home page,
 * structured data, and titles and descriptions of a length search results show in full.
 * Runs in every browser project, by mouse or touch and by keyboard.
 */

const TRUST_PAGES = [
  { link: 'Terms of use', path: '/terms/', heading: 'Terms of use' },
  { link: 'Contact', path: '/contact/', heading: 'Contact' },
  { link: 'Methodology', path: '/methodology/', heading: 'Methodology' },
];

/** Activates a link the way this project's visitor would: a tap on a touch screen, else a click. */
async function activate(page: Page, link: Locator): Promise<void> {
  if (test.info().project.use.hasTouch) await link.tap();
  else await link.click();
}

async function jsonLdTypes(page: Page): Promise<string[]> {
  const blocks = await page.locator('script[type="application/ld+json"]').allTextContents();
  const types: string[] = [];
  const walk = (value: unknown): void => {
    if (Array.isArray(value)) value.forEach(walk);
    else if (value && typeof value === 'object') {
      const type = (value as { '@type'?: unknown })['@type'];
      if (typeof type === 'string') types.push(type);
      Object.values(value).forEach(walk);
    }
  };
  for (const block of blocks) walk(JSON.parse(block));
  return types;
}

test.describe('trust pages', () => {
  for (const trust of TRUST_PAGES) {
    test(`the footer reaches ${trust.path} by pointer or touch`, async ({ page }) => {
      await page.goto('/');
      const footer = page.getByRole('contentinfo');
      await activate(page, footer.getByRole('link', { name: trust.link, exact: true }));
      await expect(page).toHaveURL(new RegExp(`${trust.path}$`));
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(trust.heading);
    });

    test(`the footer reaches ${trust.path} by keyboard`, async ({ page }) => {
      await page.goto('/about/');
      const link = page
        .getByRole('contentinfo')
        .getByRole('link', { name: trust.link, exact: true });
      await link.focus();
      await expect(link).toBeFocused();
      await page.keyboard.press('Enter');
      await expect(page).toHaveURL(new RegExp(`${trust.path}$`));
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(trust.heading);
    });

    test(`${trust.path} is accessible, fits a phone and carries a breadcrumb`, async ({ page }) => {
      const watch = watchPage(page);
      await page.goto(trust.path);
      await expectNoSidewaysScroll(page, trust.path);
      await expectAccessible(page, trust.path);
      expect(await jsonLdTypes(page)).toContain('BreadcrumbList');
      watch.assertClean(trust.path);
    });
  }

  test('contact gives an address on the site’s own domain, and no form', async ({ page }) => {
    await page.goto('/contact/');
    const main = page.getByRole('main');
    const mail = main.getByRole('link', { name: /^hello@/ });
    await expect(mail.first()).toBeVisible();
    const address = (await mail.first().textContent()) ?? '';
    expect(address).toMatch(/^hello@[a-z0-9.-]+$/);
    expect(address).not.toContain('www.');
    await expect(mail.first()).toHaveAttribute('href', `mailto:${address}`);
    await expect(main.locator('form, input, textarea')).toHaveCount(0);
  });

  test('methodology cites at least four primary sources outside the site', async ({ page }) => {
    await page.goto('/methodology/');
    const hrefs = await page
      .getByRole('main')
      .locator('a[href^="https://"]')
      .evaluateAll((links) => links.map((link) => (link as HTMLAnchorElement).href));
    const hosts = new Set(hrefs.map((href) => new URL(href).hostname));
    expect(hosts.size).toBeGreaterThanOrEqual(4);
    for (const href of hrefs) expect(new URL(href).protocol).toBe('https:');
  });

  // e2e/offline-all.spec.ts proves a page opens offline once visited; a tool with a large
  // engine has it only after its first run, and the copy has to say so.
  for (const path of ['/terms/', '/methodology/']) {
    test(`${path} claims offline use only as far as it is proven`, async ({ page }) => {
      await page.goto(path);
      await expect(page.getByRole('main')).toContainText(/large engine[^.]*after its first run/);
    });
  }

  test('terms point to the licenses, privacy and contact pages', async ({ page }) => {
    await page.goto('/terms/');
    const main = page.getByRole('main');
    for (const name of ['licenses page', 'privacy page', 'contact page']) {
      await expect(main.getByRole('link', { name })).toBeVisible();
    }
  });
});

test.describe('home page overview', () => {
  test('a table lists every category with typical jobs and a tool count', async ({ page }) => {
    await page.goto('/');
    const table = page.getByRole('table', { name: /Categories, typical jobs/ });
    await expect(table).toBeVisible();
    const rows = table.getByRole('row');
    // A header row and one row per category.
    await expect(rows).toHaveCount(13);
    await expect(table.getByRole('rowheader')).toHaveCount(12);
    const first = rows.nth(1);
    await expect(first.getByRole('link')).toHaveCount(4);
    await expect(first.getByRole('cell').last()).toHaveText(/^\d+$/);
  });

  test('a job in the table opens its tool by pointer or touch', async ({ page }) => {
    await page.goto('/');
    const table = page.getByRole('table', { name: /Categories, typical jobs/ });
    const job = table.getByRole('row').nth(1).getByRole('cell').first().getByRole('link').first();
    const name = (await job.textContent()) ?? '';
    await activate(page, job);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(name);
  });

  test('a category in the table opens by keyboard', async ({ page }) => {
    await page.goto('/');
    const table = page.getByRole('table', { name: /Categories, typical jobs/ });
    const category = table.getByRole('rowheader').first().getByRole('link');
    const name = ((await category.textContent()) ?? '').trim();
    await category.focus();
    await expect(category).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(name);
  });

  test('declares the site with an Organization as publisher', async ({ page }) => {
    await page.goto('/');
    const types = await jsonLdTypes(page);
    expect(types).toEqual(expect.arrayContaining(['WebSite', 'Organization']));
    expect(types).not.toContain('Person');
  });
});

test.describe('search snippets', () => {
  for (const path of ['/', '/pdf/', '/pdf/crop-pdf/', '/terms/', '/settings/']) {
    test(`${path} has a title and description search results show in full`, async ({ page }) => {
      await page.goto(path);
      const title = await page.title();
      expect(title.length, title).toBeGreaterThanOrEqual(30);
      expect(title.length, title).toBeLessThanOrEqual(65);
      const description =
        (await page.locator('meta[name="description"]').getAttribute('content')) ?? '';
      expect(description.length, description).toBeGreaterThanOrEqual(100);
      expect(description.length, description).toBeLessThanOrEqual(160);
      if (path !== '/') expect(await jsonLdTypes(page)).toContain('BreadcrumbList');
    });
  }
});

test.describe('verify page', () => {
  test('the self-test shows the browser blocking a third-party request', async ({ page }) => {
    await page.goto('/verify/');
    await expect(page.locator('h1')).toHaveText('Verify the privacy claims yourself');
    await expect(page.locator('pre')).toContainText("connect-src 'self' blob: data:");
    const button = page.getByTestId('csp-self-test');
    if (test.info().project.use.hasTouch) await button.tap();
    else await button.click();
    const result = page.locator('[data-csp-test]');
    await expect(result).toHaveAttribute('data-csp-test', 'blocked');
    await expect(result.getByRole('status')).toContainText('connect-src');
  });
});
