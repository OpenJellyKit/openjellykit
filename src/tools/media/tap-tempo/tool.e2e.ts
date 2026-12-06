import type { Page } from '@playwright/test';
import { expect, openTool, test, watchPage } from '@e2e/support';

const summary = (page: Page) => page.getByRole('status').filter({ hasText: /tap/i });
const stat = (page: Page, label: string) =>
  page.locator('dt', { hasText: label }).locator('xpath=following-sibling::dd[1]');
const COUNTING =
  'Counting your taps. The tempo below follows each one and is announced when you pause.';

/** Real time between taps: well over the 40 ms under which two taps count as one. */
const between = (page: Page) => page.waitForTimeout(150);

test('the tempo comes from when each tap happened, not from when the page handled it', async ({
  page,
}) => {
  const watch = watchPage(page);
  await openTool(page, 'media/tap-tempo');
  await expect(summary(page)).toHaveText('Tap at least twice to get a tempo.');
  // Five T presses made exactly 500 ms apart, then handled together, as on a page that was busy.
  await page.evaluate(() => {
    const taps: KeyboardEvent[] = [];
    const start = performance.now();
    for (let index = 0; index < 5; index++) {
      while (performance.now() - start < index * 500) {
        // Waiting on purpose: the page is busy while the beats go by.
      }
      taps.push(new KeyboardEvent('keydown', { key: 't', bubbles: true }));
    }
    for (const tap of taps) window.dispatchEvent(tap);
  });
  await expect(stat(page, 'Taps counted')).toHaveText('5');
  await expect(stat(page, 'Rounded')).toHaveText('120');
  await expect(summary(page)).toHaveText(COUNTING);
  watch.assertClean();
});

test('T, Enter, Space, a click and a touch each count once; a held key and typing do not', async ({
  page,
  hasTouch,
}) => {
  const watch = watchPage(page);
  await openTool(page, 'media/tap-tempo');
  const pause = page.getByRole('textbox', { name: 'Start again after a pause of' });
  await pause.fill('10');
  await pause.blur();

  await page.keyboard.press('t');
  await expect(summary(page)).toHaveText('One tap so far. Keep tapping.');
  await between(page);
  // A held key repeats; only its first press is a tap.
  await page.keyboard.down('t');
  await page.keyboard.down('t');
  await page.keyboard.down('t');
  await page.keyboard.up('t');
  await expect(stat(page, 'Taps counted')).toHaveText('2');

  const tap = page.getByRole('button', { name: 'Tap', exact: true });
  await tap.focus();
  await between(page);
  await page.keyboard.press('Enter');
  await between(page);
  await page.keyboard.press(' ');
  await expect(stat(page, 'Taps counted')).toHaveText('4');
  await between(page);
  await tap.click();
  await expect(stat(page, 'Taps counted')).toHaveText('5');
  if (hasTouch) {
    await between(page);
    await tap.tap();
    await expect(stat(page, 'Taps counted')).toHaveText('6');
  }

  await page.getByRole('textbox', { name: 'Average over' }).press('t');
  await expect(stat(page, 'Taps counted')).toHaveText(hasTouch ? '6' : '5');
  await expect(summary(page)).toHaveText(COUNTING);

  await page.getByRole('button', { name: 'Start again' }).click();
  await expect(summary(page)).toHaveText('Tap at least twice to get a tempo.');
  watch.assertClean();
});

test('a pause announces the tempo, and the next tap starts a new count', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'media/tap-tempo');
  const pause = page.getByRole('textbox', { name: 'Start again after a pause of' });
  await pause.fill('1');
  await pause.blur();
  await page.keyboard.press('t');
  await page.waitForTimeout(300);
  await page.keyboard.press('t');
  await expect(summary(page)).toHaveText(COUNTING);
  await expect(page.getByText(/^Paused: the next tap starts a new count/)).toBeVisible();
  await expect(summary(page)).toHaveText(/^\d+\.\d beats per minute from 2 taps$/);
  await page.keyboard.press('t');
  await expect(summary(page)).toHaveText('One tap so far. Keep tapping.');
  watch.assertClean();
});

test('fast taps on a touch screen are not taken as a double tap to zoom', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'media/tap-tempo');
  await expect(page.getByRole('button', { name: 'Tap', exact: true })).toHaveCSS(
    'touch-action',
    'manipulation',
  );
  watch.assertClean();
});
