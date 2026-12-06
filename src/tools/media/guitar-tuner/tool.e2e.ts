import type { Page } from '@playwright/test';
import { captureChoice, expect, openTool, test, watchPage } from '@e2e/support';

/*
 * The test browsers have no microphone, so getUserMedia is replaced before
 * the page loads: with a refusal, or with a sawtooth made by Web Audio (a
 * fundamental and every harmonic, like a string). The oscillator is left on
 * the window so a test can retune it.
 */
async function fakeMicrophone(page: Page, mode: 'tone' | 'denied', frequency = 110) {
  await page.addInitScript(
    ([wanted, hertz]) => {
      if (typeof MediaDevices !== 'function') return;
      // Replaced on the prototype, so every route to mediaDevices sees the fake.
      MediaDevices.prototype.getUserMedia = () => {
        if (wanted === 'denied') {
          return Promise.reject(new DOMException('Permission denied', 'NotAllowedError'));
        }
        const scope = window as unknown as {
          webkitAudioContext?: typeof AudioContext;
          testTone?: OscillatorNode;
        };
        const Context = window.AudioContext ?? scope.webkitAudioContext;
        const context = new Context();
        const tone = context.createOscillator();
        tone.type = 'sawtooth';
        tone.frequency.value = Number(hertz);
        const gain = context.createGain();
        gain.gain.value = 0.3;
        const destination = context.createMediaStreamDestination();
        tone.connect(gain).connect(destination);
        tone.start();
        void context.resume().catch(() => {});
        scope.testTone = tone;
        return Promise.resolve(destination.stream);
      };
    },
    [mode, String(frequency)] as const,
  );
}

async function retune(page: Page, frequency: number) {
  await page.evaluate((hertz) => {
    const tone = (window as unknown as { testTone?: OscillatorNode }).testTone;
    if (tone) tone.frequency.value = hertz;
  }, frequency);
}

/*
 * A headless browser may never start an audio clock (Firefox here does not):
 * every analyser then reads silence, and the tool says so. The test asks the
 * browser and expects readings where its audio runs, that notice where not.
 */
async function audioRuns(page: Page): Promise<boolean> {
  return page.evaluate(async () => {
    const scope = window as unknown as { webkitAudioContext?: typeof AudioContext };
    const Context = window.AudioContext ?? scope.webkitAudioContext;
    const context = new Context();
    await Promise.race([
      context.resume().catch(() => {}),
      new Promise((resolve) => setTimeout(resolve, 500)),
    ]);
    const running = context.state === 'running';
    void context.close().catch(() => {});
    return running;
  });
}

const noSound = (page: Page) =>
  page.getByRole('status').filter({ hasText: 'No sound is reaching the page' });

const meter = (page: Page) => page.getByRole('meter', { name: 'Offset from the target' });
const startTuning = (page: Page) => page.getByRole('button', { name: 'Start tuning' });
const offered = (page: Page) => captureChoice(page, startTuning(page), ['userMedia']);

test('explains a refused microphone', async ({ page }) => {
  const watch = watchPage(page);
  await fakeMicrophone(page, 'denied');
  await openTool(page, 'media/guitar-tuner');
  if (!(await offered(page))) {
    watch.assertClean();
    return;
  }
  await startTuning(page).click();
  const alert = page.getByRole('alert').filter({ hasText: 'not allowed to use the microphone' });
  await expect(alert).toBeVisible();
  await expect(startTuning(page)).toBeEnabled();
  watch.assertClean();
});

test('names the string, says which way to turn it, and follows the peg', async ({ page }) => {
  const watch = watchPage(page);
  await fakeMicrophone(page, 'tone', 110);
  await openTool(page, 'media/guitar-tuner');
  if (!(await offered(page))) {
    watch.assertClean();
    return;
  }
  await expect(page.getByRole('listitem').filter({ hasText: 'String 6: E2' })).toBeVisible();
  await startTuning(page).click();
  if (!(await audioRuns(page))) {
    await expect(noSound(page)).toBeVisible({ timeout: 10_000 });
    await expect(meter(page)).toHaveAttribute('aria-valuetext', /^Listening/);
    await page.getByRole('button', { name: 'Stop' }).click();
    await expect(noSound(page)).toHaveCount(0);
    watch.assertClean();
    return;
  }

  await expect(meter(page)).toHaveAttribute('aria-valuetext', 'In tune', { timeout: 10_000 });
  await expect(page.locator('li[aria-current="true"]')).toContainText('String 5: A2');
  await expect(noSound(page)).toHaveCount(0);

  // 112 Hz is 31 cents above A2.
  await retune(page, 112);
  await expect(meter(page)).toHaveAttribute('aria-valuetext', /^Sharp by 3[01] cents: tune down$/);
  await retune(page, 81);
  await expect(meter(page)).toHaveAttribute('aria-valuetext', /^Flat by 3\d cents: tune up$/);
  await expect(page.locator('li[aria-current="true"]')).toContainText('String 6: E2');

  await page.getByRole('button', { name: 'Stop' }).click();
  await expect(startTuning(page)).toBeVisible();
  watch.assertClean();
});

test('tunes any note against a moved reference in chromatic mode', async ({ page }) => {
  const watch = watchPage(page);
  await fakeMicrophone(page, 'tone', 432);
  await openTool(page, 'media/guitar-tuner');
  if (!(await offered(page))) {
    watch.assertClean();
    return;
  }
  await page.getByLabel('Tuning').selectOption('chromatic');
  await page.getByRole('textbox', { name: 'Reference A4' }).fill('432');
  await startTuning(page).click();
  if (await audioRuns(page)) {
    await expect(meter(page)).toHaveAttribute('aria-valuetext', 'In tune', { timeout: 10_000 });
    await expect(page.getByText('Nearest note A4, 432.0 Hz')).toBeVisible();
  } else {
    await expect(noSound(page)).toBeVisible({ timeout: 10_000 });
  }
  await expect(page.getByText('String 6: E2')).toHaveCount(0);
  watch.assertClean();
});
