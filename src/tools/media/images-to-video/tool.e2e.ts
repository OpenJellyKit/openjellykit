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

test.describe.configure({ timeout: 150_000 });

const NO_ENCODER = 'This browser cannot make video files.';
const NO_MP4_SOUND = 'This browser cannot encode sound for an MP4 file.';

/**
 * What the tool should do in this browser: the page is asked the very questions the tool asks
 * (`isConfigSupported` for the configurations a render uses, the recorder's types), and the
 * engine's decision for those answers is the outcome the test expects. Nothing is assumed about
 * any browser, so each test passes with and without each capability.
 */
async function expected(page: Page, input: ProbeInput, ask: OutputAsk) {
  const candidates = renderProbeCandidates(input);
  const answers = await page.evaluate(askEncodersInPage, candidates);
  return decideOutput(ask, capabilitiesFromAnswers(candidates, answers));
}

/** How far a file's length may be from the asked one: a real-time recording can drop frames. */
const slack = (kind: 'encode' | 'record') => (kind === 'encode' ? 0.1 : 0.75);

/**
 * A JPEG stored 64 × 32, left half red and right half blue, whose EXIF says "turn 90° clockwise
 * to show": shown upright it is 32 × 64, red on top and blue below.
 */
async function turnedJpeg(page: Page): Promise<Buffer> {
  const bytes = await page.evaluate(async () => {
    const canvas = document.createElement('canvas');
    canvas.width = 64;
    canvas.height = 32;
    const context = canvas.getContext('2d') as CanvasRenderingContext2D;
    context.fillStyle = '#ff0000';
    context.fillRect(0, 0, 32, 32);
    context.fillStyle = '#0000ff';
    context.fillRect(32, 0, 32, 32);
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, 'image/jpeg', 0.95),
    );
    return Array.from(new Uint8Array(await (blob as Blob).arrayBuffer()));
  });
  // APP1 "Exif", big-endian TIFF, one IFD entry: Orientation (0x0112), SHORT, 1, value 6.
  const tiff = [
    0x4d, 0x4d, 0x00, 0x2a, 0x00, 0x00, 0x00, 0x08, 0x00, 0x01, 0x01, 0x12, 0x00, 0x03, 0x00, 0x00,
    0x00, 0x01, 0x00, 0x06, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00,
  ];
  const payload = [0x45, 0x78, 0x69, 0x66, 0x00, 0x00, ...tiff];
  const length = payload.length + 2;
  const app1 = [0xff, 0xe1, length >> 8, length & 0xff, ...payload];
  return Buffer.from([...bytes.slice(0, 2), ...app1, ...bytes.slice(2)]);
}

async function probe(page: Page, bytes: Buffer, name: string, points: [number, number][]) {
  const type = name.endsWith('.mp4')
    ? 'video/mp4; codecs="avc1.42E01E"'
    : 'video/webm; codecs="vp8"';
  return page.evaluate(probeVideoInPage, { base64: bytes.toString('base64'), type, points });
}

const isRed = ([r, g, b]: number[]) => (r ?? 0) > 150 && (g ?? 0) < 90 && (b ?? 0) < 90;
const isBlue = ([r, g, b]: number[]) => (b ?? 0) > 150 && (r ?? 0) < 90 && (g ?? 0) < 90;
const isDark = (rgb: number[]) => rgb.every((v) => v < 40);

async function add(page: Page, files: { name: string; mimeType: string; buffer: Buffer }[]) {
  await page.locator('input[type="file"]').first().setInputFiles(files);
}

const WEBKIT_PLACARD = /Button failed to load, iconName = [\w-]+-placard/;

function watchVideoPage(page: Page) {
  const watch = watchPage(page);
  watch.allow(
    WEBKIT_PLACARD,
    'Playwright WebKit fails to load its own media-control placard icons for blob: videos',
  );
  return watch;
}

test('makes an MP4 of a phone photo turned by its EXIF orientation, which plays', async ({
  page,
}) => {
  const watch = watchVideoPage(page);
  await openTool(page, 'media/images-to-video');
  await add(page, [{ name: 'turned.jpg', mimeType: 'image/jpeg', buffer: await turnedJpeg(page) }]);
  await expect(page.getByText('turned.jpg')).toBeVisible();
  await page.getByRole('textbox', { name: 'Seconds per image' }).fill('2');
  await page.getByRole('combobox', { name: 'Video size' }).selectOption('square-1080');
  await page.getByText('24', { exact: true }).click();
  const decision = await expected(
    page,
    { width: 1080, height: 1080, frameRate: 24, channels: 0 },
    { container: 'mp4', sound: false },
  );
  const make = page.getByRole('button', { name: 'Make video' });
  if (decision.kind === 'refuse') {
    // Said before any work, and nothing to press.
    await expect(page.getByText(NO_ENCODER)).toBeVisible({ timeout: 20_000 });
    await expect(make).toBeDisabled();
    watch.assertClean();
    return;
  }
  await expect(make).toBeEnabled({ timeout: 20_000 });
  await make.click();
  const download = page.getByRole('button', { name: 'Download video' });
  await expect(download).toBeVisible({ timeout: 120_000 });
  await expect(page.getByText(/^Done: .*, 0:02\.$/)).toBeVisible();
  const { name, bytes } = await savedFile(page, () => download.click());
  expect(name).toBe(`slideshow.${decision.container}`);
  const info = await readMediaContainer(bytesSource(new Uint8Array(bytes)));
  expect(info.tracks.map((track) => track.kind)).toEqual(['video']);
  expect(info.tracks[0]).toMatchObject({ width: 1080, height: 1080 });
  if (decision.kind === 'encode') {
    expect(Math.abs((info.durationSeconds ?? 0) - 2)).toBeLessThan(0.1);
  }
  const seen = await probe(page, bytes, name, [
    [0.5, 0.25],
    [0.5, 0.75],
    [0.08, 0.5],
  ]);
  if (seen.canPlay) {
    expect(seen.width).toBe(1080);
    expect(seen.height).toBe(1080);
    expect(Math.abs(seen.duration - 2)).toBeLessThan(slack(decision.kind));
    const [top, bottom, side] = seen.samples;
    expect(isRed(top ?? []), `top ${top?.join()}`).toBe(true);
    expect(isBlue(bottom ?? []), `bottom ${bottom?.join()}`).toBe(true);
    expect(isDark(side ?? []), `side ${side?.join()}`).toBe(true);
  }
  watch.assertClean();
});

test('keeps the music: in MP4 where it can, else says so and makes a WebM that does', async ({
  page,
}) => {
  const watch = watchVideoPage(page);
  await openTool(page, 'media/images-to-video');
  await add(page, [
    { name: 'one.png', mimeType: 'image/png', buffer: makePng(64, 48) },
    { name: 'two.png', mimeType: 'image/png', buffer: makePng(48, 64) },
    { name: 'music.wav', mimeType: 'audio/wav', buffer: makeWav(5) },
  ]);
  await expect(page.getByText('music.wav')).toBeVisible();
  await page.getByRole('textbox', { name: 'Seconds per image' }).fill('1');
  await page.getByRole('combobox', { name: 'Video size' }).selectOption('landscape-720');
  await page.getByText('24', { exact: true }).click();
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
    // The sound is never dropped unasked: said before any work, with the format that keeps it.
    await expect(page.getByText(NO_MP4_SOUND)).toBeVisible({ timeout: 20_000 });
    await expect(make).toBeDisabled();
    if (decision.offer !== 'webm') {
      watch.assertClean();
      return;
    }
    await expect(page.getByText(/Choose WebM to keep the sound/)).toBeVisible();
    await page.getByText('WebM', { exact: true }).click();
    await expect(page.getByText(NO_MP4_SOUND)).toBeHidden();
    decision = await expected(page, input, { container: 'webm', sound: true });
  }
  if (decision.kind === 'refuse') throw new Error('the offered format must keep the sound');
  await expect(make).toBeEnabled({ timeout: 20_000 });
  await make.click();
  const download = page.getByRole('button', { name: 'Download video' });
  await expect(download).toBeVisible({ timeout: 120_000 });
  const { name, bytes } = await savedFile(page, () => download.click());
  expect(name).toBe(`slideshow.${decision.container}`);
  const info = await readMediaContainer(bytesSource(new Uint8Array(bytes)));
  expect(info.tracks.map((track) => track.kind).sort()).toEqual(['audio', 'video']);
  expect(info.tracks.find((track) => track.kind === 'video')).toMatchObject({
    width: 1280,
    height: 720,
  });
  if (decision.kind === 'encode') {
    // Sound and picture end together, as written in the file (a WebM keeps one length for
    // the file; an MP4 keeps one for each track as well).
    expect(Math.abs((info.durationSeconds ?? 0) - 2)).toBeLessThan(0.1);
    for (const track of info.tracks) {
      if (track.durationSeconds === null) continue;
      expect(Math.abs(track.durationSeconds - 2), track.kind).toBeLessThan(0.1);
    }
  }
  const seen = await probe(page, bytes, name, [[0.5, 0.5]]);
  if (seen.canPlay) {
    expect(seen.width).toBe(1280);
    expect(seen.height).toBe(720);
    // The sound is cut to the pictures' length: both end together.
    expect(Math.abs(seen.duration - 2)).toBeLessThan(slack(decision.kind) + 0.05);
    const [middle] = seen.samples;
    expect(isDark(middle ?? []), `middle ${middle?.join()}`).toBe(false);
  }
  watch.assertClean();
});

test('records in real time where the browser has no WebCodecs video encoder', async ({ page }) => {
  await page.addInitScript(() => {
    delete (globalThis as { VideoEncoder?: unknown }).VideoEncoder;
  });
  const watch = watchVideoPage(page);
  await openTool(page, 'media/images-to-video');
  await add(page, [{ name: 'only.png', mimeType: 'image/png', buffer: makePng(80, 60) }]);
  await page.getByRole('textbox', { name: 'Seconds per image' }).fill('1.5');
  await page.getByRole('combobox', { name: 'Video size' }).selectOption('landscape-720');
  await page.getByText('WebM', { exact: true }).click();
  const decision = await expected(
    page,
    { width: 1280, height: 720, frameRate: 30, channels: 0 },
    { container: 'webm', sound: false },
  );
  expect(decision.kind).not.toBe('encode');
  const make = page.getByRole('button', { name: 'Make video' });
  if (decision.kind === 'refuse') {
    // No canvas recorder either: said before any work.
    await expect(page.getByText(NO_ENCODER)).toBeVisible({ timeout: 20_000 });
    await expect(make).toBeDisabled();
    watch.assertClean();
    return;
  }
  await expect(page.getByText(/recorded as it plays: it takes 0:01/)).toBeVisible({
    timeout: 20_000,
  });
  await make.click();
  await expect(page.getByText(/Recording in real time/)).toBeVisible();
  const download = page.getByRole('button', { name: 'Download video' });
  await expect(download).toBeVisible({ timeout: 60_000 });
  const { name, bytes } = await savedFile(page, () => download.click());
  expect(name).toMatch(/^slideshow\.(webm|mp4)$/);
  const info = await readMediaContainer(bytesSource(new Uint8Array(bytes)));
  expect(info.tracks.map((track) => track.kind)).toEqual(['video']);
  const seen = await probe(page, bytes, name, [[0.5, 0.5]]);
  if (seen.canPlay) {
    expect(seen.width).toBe(1280);
    expect(seen.height).toBe(720);
    // A slow machine drops frames in real time: the length is close, the picture is right.
    expect(Number.isFinite(seen.reportedDuration)).toBe(true);
    expect(Math.abs(seen.duration - 1.5)).toBeLessThan(slack('record'));
    const [middle] = seen.samples;
    expect(isDark(middle ?? []), `middle ${middle?.join()}`).toBe(false);
  }
  watch.assertClean();
});
