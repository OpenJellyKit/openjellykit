import type { Page } from '@playwright/test';
import { bytesSource, readMediaContainer } from '@/engines/media-container';
import {
  askEncodersInPage,
  capabilitiesFromAnswers,
  decideOutput,
  probeVideoInPage,
  renderProbeCandidates,
  type OutputAsk,
  type ProbeInput,
} from '@/engines/video-render';
import { expect, makePng, makeWav, openTool, savedFile, test, watchPage } from '@e2e/support';
import { layoutFrame } from './logic';

test.describe.configure({ timeout: 150_000 });

const NO_ENCODER = 'This browser cannot make video files.';
const NO_MP4_SOUND = 'This browser cannot encode sound for an MP4 file.';

/**
 * What the tool should do in this browser: the page is asked the very questions the tool asks,
 * and the engine's decision for those answers is the outcome expected. Nothing is assumed about
 * any browser, so the test passes with and without each capability.
 */
async function expected(page: Page, input: ProbeInput, ask: OutputAsk) {
  const candidates = renderProbeCandidates(input);
  const answers = await page.evaluate(askEncodersInPage, candidates);
  return decideOutput(ask, capabilitiesFromAnswers(candidates, answers));
}

async function addClip(page: Page) {
  await page
    .locator('input[type="file"]')
    .first()
    .setInputFiles([
      { name: 'episode.wav', mimeType: 'audio/wav', buffer: makeWav(3) },
      { name: 'cover.png', mimeType: 'image/png', buffer: makePng(64, 64) },
    ]);
  await expect(page.getByText('episode.wav (0:03)')).toBeVisible({ timeout: 20_000 });
}

test('makes a video of the clip with its waveform, cover and captions, which plays', async ({
  page,
}) => {
  const watch = watchPage(page);
  watch.allow(
    /Button failed to load, iconName = [\w-]+-placard/,
    'Playwright WebKit fails to load its own media-control placard icons for blob: videos',
  );
  await openTool(page, 'media/audiogram-video-maker');
  await addClip(page);
  await page.getByRole('textbox', { name: 'Title' }).fill('Episode one: café ☕');
  await page
    .getByRole('textbox', { name: 'Timed captions (SRT or WebVTT)' })
    .fill('1\n00:00:00,500 --> 00:00:02,500\nHello and welcome');
  await page.getByRole('combobox', { name: 'Video size' }).selectOption('landscape-720');
  await page.getByText('24', { exact: true }).click();
  await expect(page.getByRole('img', { name: /A frame of the video at 0:01/ })).toBeVisible();

  const input = { width: 1280, height: 720, frameRate: 24, channels: 2 };
  const make = page.getByRole('button', { name: 'Make video' });
  let decision = await expected(page, input, { container: 'mp4', sound: true });
  if (decision.kind === 'refuse' && decision.reason === 'no-encoder') {
    await expect(page.getByText(NO_ENCODER)).toBeVisible({ timeout: 20_000 });
    await expect(make).toBeDisabled();
    watch.assertClean();
    return;
  }
  if (decision.kind === 'refuse') {
    // A sound clip's video is never made without its sound: said before any work.
    await expect(page.getByText(NO_MP4_SOUND)).toBeVisible({ timeout: 20_000 });
    await expect(make).toBeDisabled();
    if (decision.offer !== 'webm') {
      watch.assertClean();
      return;
    }
    await page.getByText('WebM', { exact: true }).click();
    await expect(page.getByText(NO_MP4_SOUND)).toBeHidden();
    decision = await expected(page, input, { container: 'webm', sound: true });
  }
  if (decision.kind === 'refuse') throw new Error('the offered format must keep the sound');
  await expect(make).toBeEnabled({ timeout: 20_000 });
  await make.click();
  const download = page.getByRole('button', { name: 'Download video' });
  await expect(download).toBeVisible({ timeout: 120_000 });
  await expect(page.getByText(/^Done: .*, 0:03\.$/)).toBeVisible();
  const { name, bytes } = await savedFile(page, () => download.click());
  expect(name).toBe(`audiogram.${decision.container}`);
  const info = await readMediaContainer(bytesSource(new Uint8Array(bytes)));
  expect(info.tracks.map((track) => track.kind).sort()).toEqual(['audio', 'video']);
  expect(info.tracks.find((track) => track.kind === 'video')).toMatchObject({
    width: 1280,
    height: 720,
  });
  if (decision.kind === 'encode') {
    // Sound and picture end together, as written in the file (a WebM keeps one length for
    // the file; an MP4 keeps one for each track as well).
    expect(Math.abs((info.durationSeconds ?? 0) - 3)).toBeLessThan(0.1);
    for (const track of info.tracks) {
      if (track.durationSeconds === null) continue;
      expect(Math.abs(track.durationSeconds - 3), track.kind).toBeLessThan(0.1);
    }
  }

  // Halfway, the left half of the waveform is lit in its colour (#f4a259); a steady tone fills
  // every bar.
  const { wave } = layoutFrame(1280, 720, { cover: true, time: true });
  const points: [number, number][] = Array.from({ length: 9 }, (_, i) => [
    (wave.x + wave.width * (0.1 + i * 0.03)) / 1280,
    (wave.y + wave.height / 2) / 720,
  ]);
  const type = name.endsWith('.mp4')
    ? 'video/mp4; codecs="avc1.42E01E"'
    : 'video/webm; codecs="vp8"';
  const seen = await page.evaluate(probeVideoInPage, {
    base64: bytes.toString('base64'),
    type,
    points,
  });
  if (seen.canPlay) {
    expect(seen.width).toBe(1280);
    expect(seen.height).toBe(720);
    expect(Math.abs(seen.duration - 3)).toBeLessThan(decision.kind === 'encode' ? 0.15 : 0.75);
    const lit = seen.samples.filter(([r, g, b]) => r > 190 && g > 120 && g < 200 && b < 140);
    expect(lit.length, JSON.stringify(seen.samples)).toBeGreaterThan(0);
  }
  watch.assertClean();
});

test('names a timed caption line it cannot read, before any work', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'media/audiogram-video-maker');
  await addClip(page);
  await page
    .getByRole('textbox', { name: 'Timed captions (SRT or WebVTT)' })
    .fill('1\n00:00:01,000 -> 00:00:02,000\nOops');
  await expect(
    page.getByText('Timed captions, line 1: this caption has no time range above its text.'),
  ).toBeVisible();
  await expect(page.getByRole('button', { name: 'Make video' })).toBeDisabled();
  watch.assertClean();
});
