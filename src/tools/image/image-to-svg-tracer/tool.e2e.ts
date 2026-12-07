import type { Locator, Page } from '@playwright/test';
import {
  expect,
  expectAccessible,
  expectNoSidewaysScroll,
  openTool,
  savedFile,
  test,
  watchPage,
} from '@e2e/support';

const ID = 'image/image-to-svg-tracer';

/** The six colors the sample emblem is drawn in. */
const PAPER = '#f3ead7';
const SAMPLE_COLORS = [PAPER, '#1d3557', '#2a9d8f', '#e76f51', '#f4b740', '#ffffff'];

const pane = (page: Page, name: 'Preview' | 'Trace settings' | 'Result' | 'SVG code') =>
  page.getByRole('region', { name, exact: true });
const choice = (page: Page, group: 'View' | 'Mode', name: string) =>
  page.getByRole('group', { name: group, exact: true }).getByRole('button', { name, exact: true });
const stat = (page: Page, key: 'paths' | 'colors' | 'nodes' | 'size' | 'original') =>
  page.locator(`[data-trace-stat="${key}"]`);
const traced = (page: Page, name: string) =>
  page.getByRole('img', { name: `${name} traced as an SVG`, exact: true });
const stage = (page: Page) => page.locator('[data-trace-stage]');

const SAMPLE_ALT = 'The sample: a round emblem of two snowy peaks under a ring-shaped sun';

/** The sample, traced with one click: what most tests start from. */
async function openWithSample(page: Page) {
  await openTool(page, ID);
  await page.getByRole('button', { name: 'Trace the sample', exact: true }).click();
  await expect(traced(page, 'sample-emblem.png')).toBeVisible({ timeout: 30_000 });
  await expect(stat(page, 'colors')).toHaveText('6');
}

const download = (page: Page) =>
  savedFile(page, () => page.getByRole('button', { name: 'Download .svg', exact: true }).click());

type Parsed = {
  wellFormed: boolean;
  root: string;
  width: string | null;
  height: string | null;
  viewBox: string | null;
  fills: string[];
  strokes: (string | null)[];
  paths: number;
  evenOdd: number;
  other: string[];
};

/** The file as the browser's own XML parser reads it. */
function parseSvg(page: Page, text: string): Promise<Parsed> {
  return page.evaluate((svg) => {
    const document = new DOMParser().parseFromString(svg, 'image/svg+xml');
    const root = document.documentElement;
    const groups = [...root.children];
    return {
      wellFormed: document.querySelector('parsererror') === null,
      root: `${root.namespaceURI} ${root.localName}`,
      width: root.getAttribute('width'),
      height: root.getAttribute('height'),
      viewBox: root.getAttribute('viewBox'),
      fills: groups.map((group) => group.getAttribute('fill') ?? ''),
      strokes: groups.map((group) => group.getAttribute('stroke')),
      paths: root.querySelectorAll('path').length,
      evenOdd: root.querySelectorAll('path[fill-rule="evenodd"]').length,
      other: [...root.querySelectorAll('*')]
        .map((element) => element.localName)
        .filter((name) => name !== 'g' && name !== 'path'),
    };
  }, text);
}

/** Sets a slider to its lowest or highest value, the way a keyboard does. */
async function slide(page: Page, name: string, key: 'Home' | 'End') {
  await pane(page, 'Trace settings').getByLabel(name, { exact: true }).focus();
  await page.keyboard.press(key);
}

/** A small logo drawn in the page and saved as a PNG: flat blue and red on white. */
async function makeLogo(page: Page): Promise<Buffer> {
  const encoded = await page.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 200;
    canvas.height = 120;
    const context = canvas.getContext('2d')!;
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, 200, 120);
    context.fillStyle = '#0000ff';
    context.beginPath();
    context.arc(60, 60, 40, 0, Math.PI * 2);
    context.arc(60, 60, 18, 0, Math.PI * 2, true);
    context.fill();
    context.fillStyle = '#ff0000';
    context.fillRect(120, 30, 60, 60);
    return canvas.toDataURL('image/png').split(',')[1]!;
  });
  return Buffer.from(encoded, 'base64');
}

async function give(page: Page, name: string, buffer: Buffer, mimeType = 'image/png') {
  await page.locator('input[type="file"]').setInputFiles({ name, mimeType, buffer });
}

async function sliderValue(slider: Locator): Promise<number> {
  return Number(await slider.getAttribute('aria-valuenow'));
}

test('shows a sample, traces it with one click and saves a well-formed SVG', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, ID);
  // On arrival: the sample as a picture, and one button to trace it.
  await expect(page.getByRole('img', { name: SAMPLE_ALT, exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Trace the sample', exact: true })).toBeVisible();
  await expect(page.locator('[data-trace-stat]')).toHaveCount(0);
  await expectAccessible(page, 'the tracer as it opens');
  await expectNoSidewaysScroll(page, 'the tracer as it opens');

  await page.getByRole('button', { name: 'Trace the sample', exact: true }).click();
  await expect(traced(page, 'sample-emblem.png')).toBeVisible({ timeout: 30_000 });
  await expect(stat(page, 'colors')).toHaveText('6');
  await expect(pane(page, 'Preview')).toContainText('This is a sample emblem.');
  await expect(stat(page, 'size')).toHaveText(/^\d+(\.\d+)? KB$/);
  await expect(stat(page, 'original')).toHaveText(/^\d+(\.\d+)? KB$/);
  // The colors of the emblem, found exactly.
  for (const hex of SAMPLE_COLORS) {
    await expect(pane(page, 'Result').getByRole('listitem').filter({ hasText: hex })).toBeVisible();
  }
  await expectAccessible(page, 'the tracer with the sample traced');
  await expectNoSidewaysScroll(page, 'the tracer with the sample traced');

  const file = await download(page);
  expect(file.name).toBe('sample-emblem.svg');
  const text = file.bytes.toString('utf8');
  expect(text.startsWith('<svg xmlns="http://www.w3.org/2000/svg" ')).toBe(true);
  const svg = await parseSvg(page, text);
  expect(svg.wellFormed).toBe(true);
  expect(svg.root).toBe('http://www.w3.org/2000/svg svg');
  // The emblem's own size, and the larger size it was traced at.
  expect(svg).toMatchObject({ width: '720', height: '720', viewBox: '0 0 1536 1536', other: [] });
  expect([...svg.fills].sort()).toEqual([...SAMPLE_COLORS].sort());
  // The paper is the largest area, so it is drawn first.
  expect(svg.fills[0]).toBe(PAPER);
  // Touching colors each carry an outline of their own color.
  expect(svg.strokes).toEqual(svg.fills);
  // The ring, the sun and the paper each have a hole.
  expect(svg.evenOdd).toBeGreaterThanOrEqual(3);
  expect(svg.paths).toBeGreaterThanOrEqual(14);
  expect(svg.paths).toBeLessThanOrEqual(30);
  await expect(stat(page, 'paths')).toHaveText(String(svg.paths));
  // A vector of a flat emblem is far smaller than its pixels.
  expect(file.bytes.length).toBeLessThan(40_000);
  watch.assertClean();
});

test('traces in black and white, and in grays', async ({ page }) => {
  await openWithSample(page);
  const settings = pane(page, 'Trace settings');
  await expect(settings.getByLabel('Colors', { exact: true })).toBeVisible();

  await choice(page, 'Mode', 'Black & white').click();
  await expect(choice(page, 'Mode', 'Black & white')).toHaveAttribute('aria-pressed', 'true');
  await expect(stat(page, 'colors')).toHaveText('1');
  await expect(settings.getByLabel('Threshold', { exact: true })).toBeVisible();
  await expect(settings.getByLabel('Invert', { exact: true })).toBeVisible();
  await expect(settings.getByLabel('Colors', { exact: true })).toHaveCount(0);
  await expect(settings.getByLabel('Remove background', { exact: true })).toHaveCount(0);
  const ink = await parseSvg(page, (await download(page)).bytes.toString('utf8'));
  expect(ink).toMatchObject({ wellFormed: true, fills: ['#000000'], strokes: [null] });
  expect(ink.paths).toBeGreaterThan(0);

  // With the threshold at its lowest nothing is dark enough to be ink, and the page says so.
  await slide(page, 'Threshold', 'Home');
  await expect(stat(page, 'paths')).toHaveText('0');
  await expect(page.getByText('Nothing to trace at these settings')).toBeVisible();
  // Inverted, everything is.
  await settings.getByLabel('Invert', { exact: true }).check();
  await expect(stat(page, 'paths')).toHaveText('1');
  await expect(page.getByText('Nothing to trace at these settings')).toHaveCount(0);

  await choice(page, 'Mode', 'Grayscale').click();
  await expect(settings.getByLabel('Shades', { exact: true })).toBeVisible();
  await expect(settings.getByLabel('Threshold', { exact: true })).toHaveCount(0);
  await expect(stat(page, 'colors')).toHaveText(/^[2-4]$/);
  const gray = await parseSvg(page, (await download(page)).bytes.toString('utf8'));
  expect(gray.wellFormed).toBe(true);
  for (const fill of gray.fills) expect(fill).toMatch(/^#([0-9a-f]{2})\1\1$/);
  await slide(page, 'Shades', 'Home');
  await expect(stat(page, 'colors')).toHaveText('2');
});

test('compares the trace with the original: split, side by side and outline', async ({ page }) => {
  await openWithSample(page);
  await expect(stage(page)).toHaveAttribute('data-trace-stage', 'svg');

  await choice(page, 'View', 'Split').click();
  const divider = page.getByRole('slider', {
    name: 'Position of the divider between the original and the SVG',
  });
  await expect(divider).toBeVisible();
  expect(await sliderValue(divider)).toBe(50);
  await expect(divider).toHaveAttribute('aria-valuetext', '50% original');

  // By keyboard.
  await divider.focus();
  await page.keyboard.press('ArrowRight');
  expect(await sliderValue(divider)).toBe(52);
  await page.keyboard.press('Shift+ArrowLeft');
  expect(await sliderValue(divider)).toBe(42);
  await page.keyboard.press('Home');
  expect(await sliderValue(divider)).toBe(0);
  await page.keyboard.press('End');
  expect(await sliderValue(divider)).toBe(100);

  // By pointer: a press puts the divider there, and a drag takes it along.
  await divider.scrollIntoViewIfNeeded();
  const box = (await divider.boundingBox())!;
  const y = box.y + box.height / 2;
  await page.mouse.move(box.x + box.width * 0.25, y);
  await page.mouse.down();
  await expect.poll(() => sliderValue(divider)).toBe(25);
  await page.mouse.move(box.x + box.width * 0.5, y, { steps: 4 });
  await page.mouse.move(box.x + box.width * 0.8, y, { steps: 4 });
  await page.mouse.up();
  await expect.poll(() => sliderValue(divider)).toBe(80);
  // Let go, it stays where it was left.
  await page.mouse.move(box.x + box.width * 0.1, y);
  expect(await sliderValue(divider)).toBe(80);
  await expectNoSidewaysScroll(page, 'the split view');

  await choice(page, 'View', 'Side by side').click();
  await expect(
    page.getByRole('img', { name: 'sample-emblem.png, the original picture', exact: true }),
  ).toBeVisible();
  await expect(traced(page, 'sample-emblem.png')).toBeVisible();
  await expect(divider).toHaveCount(0);
  await expectNoSidewaysScroll(page, 'the side by side view');

  await choice(page, 'View', 'Outline').click();
  const outline = page.getByRole('img', {
    name: /^Outline of sample-emblem\.png: \d+ traced paths/,
  });
  await expect(outline).toBeVisible();
  const wire = outline.locator('path');
  await expect(wire).toHaveAttribute('fill', 'none');
  expect((await wire.getAttribute('d'))!.length).toBeGreaterThan(1000);
  await expectAccessible(page, 'the outline view');

  // The checkerboard behind the picture can be switched off.
  const checker = page.getByRole('button', { name: 'Show transparency checkerboard' });
  await expect(checker).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.checker').filter({ has: stage(page) })).toHaveCount(1);
  await checker.click();
  await expect(checker).toHaveAttribute('aria-pressed', 'false');
  await expect(page.locator('.checker').filter({ has: stage(page) })).toHaveCount(0);
});

test('removes the background, and resets', async ({ page }) => {
  await openWithSample(page);
  const settings = pane(page, 'Trace settings');
  const reset = settings.getByRole('button', { name: 'Reset' });
  await expect(reset).toBeDisabled();

  await settings.getByLabel('Remove background', { exact: true }).check();
  await expect(stat(page, 'colors')).toHaveText('5');
  await expect(page.locator('[data-trace-background]')).toHaveText(`Background ${PAPER} removed`);
  const svg = await parseSvg(page, (await download(page)).bytes.toString('utf8'));
  expect(svg.wellFormed).toBe(true);
  expect(svg.fills).not.toContain(PAPER);
  expect([...svg.fills].sort()).toEqual(SAMPLE_COLORS.filter((hex) => hex !== PAPER).sort());

  // Fewer colors, straight edges: every setting takes effect, and Reset undoes them all.
  await slide(page, 'Colors', 'Home');
  await expect(stat(page, 'colors')).toHaveText('1');
  await slide(page, 'Smoothing', 'Home');
  await expect(reset).toBeEnabled();
  await reset.click();
  await expect(stat(page, 'colors')).toHaveText('6');
  await expect(page.locator('[data-trace-background]')).toHaveCount(0);
  await expect(settings.getByLabel('Remove background', { exact: true })).not.toBeChecked();
  await expect(reset).toBeDisabled();
});

test('shows the SVG code and copies it', async ({ page }) => {
  // Reading the clipboard back is not allowed everywhere, so what the page writes is recorded.
  await page.addInitScript(() => {
    const written: string[] = [];
    (window as unknown as { written: string[] }).written = written;
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: {
        writeText: (text: string) => {
          written.push(text);
          return Promise.resolve();
        },
      },
    });
  });
  await openWithSample(page);
  const code = pane(page, 'SVG code');
  const toggle = code.getByRole('button', { name: 'Show SVG code' });
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await expect(page.locator('[data-trace-code]')).toHaveCount(0);
  await toggle.click();
  const shown = page.locator('[data-trace-code]');
  await expect(shown).toBeVisible();
  await expect(shown).toContainText('<svg xmlns="http://www.w3.org/2000/svg" width="720"');
  await expect(code.getByRole('button', { name: 'Hide SVG code' })).toHaveAttribute(
    'aria-expanded',
    'true',
  );
  await expectNoSidewaysScroll(page, 'the SVG code');

  await code.getByRole('button', { name: 'Copy SVG', exact: true }).click();
  const written = await page.evaluate(() => (window as unknown as { written: string[] }).written);
  expect(written).toHaveLength(1);
  const copied = written[0]!;
  expect((await parseSvg(page, copied)).wellFormed).toBe(true);
  // What is copied is what is saved.
  expect((await download(page)).bytes.toString('utf8')).toBe(copied);
});

test('traces an uploaded PNG at its own size, and goes back to the sample', async ({ page }) => {
  const watch = watchPage(page);
  // Straight from the page as it opens: no sample first.
  await openTool(page, ID);
  await give(page, 'my logo.png', await makeLogo(page));
  await expect(traced(page, 'my logo.png')).toBeVisible({ timeout: 30_000 });
  const preview = pane(page, 'Preview');
  await expect(preview).toContainText('my logo.png · 200 × 120 px');
  // A small picture is traced at four times its size.
  await expect(preview).toContainText('Traced at 800 × 480 px');
  await expect(stat(page, 'colors')).toHaveText('3');
  await expect(stat(page, 'paths')).toHaveText('4');

  const file = await download(page);
  expect(file.name).toBe('my logo.svg');
  const svg = await parseSvg(page, file.bytes.toString('utf8'));
  expect(svg).toMatchObject({
    wellFormed: true,
    width: '200',
    height: '120',
    viewBox: '0 0 800 480',
    fills: ['#ffffff', '#0000ff', '#ff0000'],
    paths: 4,
    other: [],
  });
  // The white ground has two holes (the ring and the square); the ring has one.
  expect(svg.evenOdd).toBe(2);

  await preview.getByRole('button', { name: 'Try the sample emblem' }).click();
  await expect(traced(page, 'sample-emblem.png')).toBeVisible();
  await expect(stat(page, 'colors')).toHaveText('6');
  watch.assertClean();
});

test('says so when a file is not a picture, and keeps what was there', async ({ page }) => {
  await openWithSample(page);
  await give(page, 'broken.png', Buffer.from('this is not a PNG at all'));
  // (The framework keeps an empty alert of its own on every page.)
  await expect(page.getByRole('alert').filter({ hasText: /\S/ })).toBeVisible();
  await expect(traced(page, 'sample-emblem.png')).toBeVisible();
  await expect(stat(page, 'colors')).toHaveText('6');
});
