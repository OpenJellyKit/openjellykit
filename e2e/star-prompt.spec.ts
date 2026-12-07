import { expect, test } from '@playwright/test';
import { storageKey } from '../src/lib/storage';
import { siteConfig } from '../src/site.config';
import { expectAccessible, expectNoSidewaysScroll, watchPage } from './support';

const repo = siteConfig.repoUrl ?? '';

test.describe('dismissible GitHub Star prompt', () => {
  test.skip(repo === '', 'this copy of the site names no repository');

  test('appears after a short delay, links to GitHub, pauses on mouse hover, and persists dismissal', async ({
    page,
  }) => {
    const watch = watchPage(page);
    await page.goto('/');

    const prompt = page.locator('[data-star-prompt]');
    await expect(prompt).toHaveCount(0);

    // Appears politely after the landing delay (~5s).
    await expect(prompt).toBeVisible({ timeout: 8000 });

    const cta = prompt.getByRole('link', { name: 'Star on GitHub' });
    await expect(cta).toBeVisible();
    await expect(cta).toHaveAttribute('href', repo);
    await expect(cta).toHaveAttribute('target', '_blank');
    await expect(cta).toHaveAttribute('rel', 'noopener noreferrer');

    await expectNoSidewaysScroll(page, 'home with star prompt');
    await expectAccessible(page, 'home with star prompt');

    // Mouse hover pauses the progress hairline so desktop readers never race a timer.
    if (!test.info().project.use.hasTouch) {
      await prompt.hover();
      const progressBefore = await prompt.locator('.origin-left').evaluate((el) => {
        return getComputedStyle(el).transform;
      });
      await page.waitForTimeout(400);
      const progressAfter = await prompt.locator('.origin-left').evaluate((el) => {
        return getComputedStyle(el).transform;
      });
      expect(progressAfter).toBe(progressBefore);
    }

    // Dismissing via X hides the prompt and persists in localStorage across reload.
    await prompt.getByRole('button', { name: 'Dismiss' }).click();
    await expect(prompt).toHaveCount(0);

    await page.reload();
    await page.waitForTimeout(5600);
    await expect(prompt).toHaveCount(0);

    watch.assertClean('star prompt lifecycle');
  });

  test('fits cleanly on narrow mobile viewports (375px and 320px) with no sideways scroll', async ({
    page,
  }) => {
    const watch = watchPage(page);
    for (const width of [375, 320]) {
      await page.setViewportSize({ width, height: 740 });
      await page.goto('/');
      const prompt = page.locator('[data-star-prompt]');
      await expect(prompt).toBeVisible({ timeout: 8000 });
      const box = await prompt.boundingBox();
      expect(box, `prompt visible at ${width}px`).not.toBeNull();
      expect(box!.x, `left inset at ${width}px`).toBeGreaterThanOrEqual(8);
      expect(box!.x + box!.width, `right edge fits within ${width}px`).toBeLessThanOrEqual(
        width - 8,
      );
      await expectNoSidewaysScroll(page, `star prompt at ${width}px`);
    }
    watch.assertClean('star prompt narrow viewports');
  });

  test('clicking Star on GitHub marks it starred and permanently dismisses the prompt', async ({
    page,
  }) => {
    const watch = watchPage(page);
    await page.goto('/');
    const prompt = page.locator('[data-star-prompt]');
    await expect(prompt).toBeVisible({ timeout: 8000 });

    const cta = prompt.getByRole('link', { name: 'Star on GitHub' });
    // Prevent actually navigating off-origin to GitHub in CI while letting the React onClick run.
    await cta.evaluate((el) => {
      el.addEventListener('click', (event) => event.preventDefault());
    });
    await cta.click();
    await expect(prompt).toHaveCount(0);

    const saved = await page.evaluate(
      (key) => window.localStorage.getItem(key),
      storageKey('star-prompt'),
    );
    expect(saved).toBe('starred');
    watch.assertClean('star prompt CTA click');
  });

  test('reappears after Erase local data in Settings clears stored dismissal', async ({ page }) => {
    const watch = watchPage(page);
    await page.goto('/');
    const prompt = page.locator('[data-star-prompt]');
    await expect(prompt).toBeVisible({ timeout: 8000 });
    await prompt.getByRole('button', { name: 'Dismiss' }).click();
    await expect(prompt).toHaveCount(0);

    await page.goto('/settings/');
    await page.getByRole('button', { name: 'Erase local data' }).click();
    await page.getByRole('button', { name: 'Yes, erase it' }).click();

    await page.goto('/');
    await expect(prompt).toBeVisible({ timeout: 8000 });
    watch.assertClean('star prompt after erase local data');
  });
});
