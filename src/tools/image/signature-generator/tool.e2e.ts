import type { Locator, Page } from '@playwright/test';
import { expect, openTool, savedFile, test, watchPage } from '@e2e/support';

/** A wavy line across the left part of the surface, as fractions of its box. */
const WAVE = Array.from({ length: 24 }, (_, i) => ({
  x: 0.1 + i * 0.02,
  y: 0.55 + 0.15 * Math.sin(i / 3),
}));

async function drawWithMouse(page: Page, surface: Locator) {
  const box = (await surface.boundingBox())!;
  const at = (p: { x: number; y: number }) =>
    [box.x + p.x * box.width, box.y + p.y * box.height] as const;
  await page.mouse.move(...at(WAVE[0]!));
  await page.mouse.down();
  for (const point of WAVE.slice(1)) await page.mouse.move(...at(point), { steps: 2 });
  await page.mouse.up();
  // A click is a dot, like the one over an i.
  await page.mouse.click(...at({ x: 0.75, y: 0.4 }));
}

/**
 * A finger moving across the screen, through the browser's own input
 * pipeline (Chromium only, by its DevTools protocol): the browser hit-tests
 * it, applies `touch-action` and decides whether it scrolls.
 */
async function touchDrag(page: Page, points: readonly { x: number; y: number }[]) {
  const cdp = await page.context().newCDPSession(page);
  const [first, ...rest] = points;
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [first!] });
  for (const point of rest) {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [point] });
  }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await cdp.detach();
}

async function drawWithTouch(page: Page, surface: Locator, chromium: boolean) {
  const box = (await surface.boundingBox())!;
  if (chromium) {
    await touchDrag(
      page,
      WAVE.map((p) => ({ x: box.x + p.x * box.width, y: box.y + p.y * box.height })),
    );
    await page.touchscreen.tap(box.x + 0.75 * box.width, box.y + 0.4 * box.height);
    return;
  }
  // Playwright can only tap in WebKit; a finger moving across the surface is
  // dispatched as the touch Pointer Events a browser sends for one.
  await surface.evaluate((element, wave) => {
    const rect = element.getBoundingClientRect();
    const fire = (type: string, point: { x: number; y: number }) =>
      element.dispatchEvent(
        new PointerEvent(type, {
          pointerId: 41,
          pointerType: 'touch',
          isPrimary: true,
          bubbles: true,
          cancelable: true,
          buttons: type === 'pointerup' ? 0 : 1,
          pressure: type === 'pointerup' ? 0 : 1,
          clientX: rect.left + point.x * rect.width,
          clientY: rect.top + point.y * rect.height,
        }),
      );
    fire('pointerdown', wave[0]!);
    for (const point of wave.slice(1)) fire('pointermove', point);
    fire('pointerup', wave[wave.length - 1]!);
  }, WAVE);
  // A real tap: a dot.
  await page.touchscreen.tap(box.x + 0.75 * box.width, box.y + 0.4 * box.height);
}

test('draws a signature and exports a transparent PNG and an SVG', async ({
  page,
  hasTouch,
  browserName,
}) => {
  const watch = watchPage(page);
  await openTool(page, 'image/signature-generator');
  const status = page.getByRole('status').filter({ hasText: /drawn/ });
  await expect(status).toHaveText('Nothing drawn yet');
  await expect(page.getByRole('button', { name: 'Download PNG' })).toBeDisabled();

  const surface = page.getByRole('img', { name: /Signature drawing area/ });
  if (hasTouch) await drawWithTouch(page, surface, browserName === 'chromium');
  else await drawWithMouse(page, surface);
  await expect(status).toHaveText('2 strokes drawn');
  await expect(surface).toHaveAccessibleName('Signature drawing area with 2 strokes');

  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(status).toHaveText('1 stroke drawn');
  await page.getByRole('button', { name: 'Redo' }).click();
  await expect(status).toHaveText('2 strokes drawn');

  const png = await savedFile(page, () =>
    page.getByRole('button', { name: 'Download PNG' }).click(),
  );
  expect(png.savedAs).toBe('signature.png');
  const pixels = await page.evaluate(async (base64) => {
    const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
    const bitmap = await createImageBitmap(new Blob([bytes], { type: 'image/png' }));
    const canvas = document.createElement('canvas');
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const context = canvas.getContext('2d')!;
    context.drawImage(bitmap, 0, 0);
    const data = context.getImageData(0, 0, canvas.width, canvas.height).data;
    let ink = 0;
    let clear = 0;
    let blueInk = 0;
    for (let i = 0; i < data.length; i += 4) {
      const alpha = data[i + 3]!;
      if (alpha === 0) clear += 1;
      if (alpha > 200) {
        ink += 1;
        if (data[i + 2]! > data[i]! + 40) blueInk += 1;
      }
    }
    return { width: bitmap.width, height: bitmap.height, ink, clear, blueInk, corner: data[3] };
  }, png.bytes.toString('base64'));
  expect(pixels.height).toBe(200);
  expect(pixels.width).toBeGreaterThan(200);
  expect(pixels.corner).toBe(0);
  expect(pixels.ink).toBeGreaterThan(300);
  expect(pixels.clear).toBeGreaterThan(pixels.width * pixels.height * 0.3);
  expect(pixels.blueInk).toBeGreaterThan(pixels.ink * 0.9);

  const svg = await savedFile(page, () =>
    page.getByRole('button', { name: 'Download SVG' }).click(),
  );
  expect(svg.savedAs).toBe('signature.svg');
  const parsed = await page.evaluate((text) => {
    const doc = new DOMParser().parseFromString(text, 'image/svg+xml');
    const root = doc.documentElement;
    return {
      root: root.localName,
      broken: doc.getElementsByTagName('parsererror').length,
      paths: Array.from(root.querySelectorAll('path'), (path) => path.getAttribute('d') ?? ''),
      height: root.getAttribute('height'),
    };
  }, svg.bytes.toString('utf8'));
  expect(parsed.root).toBe('svg');
  expect(parsed.broken).toBe(0);
  expect(parsed.height).toBe('200');
  expect(parsed.paths).toHaveLength(2);
  for (const d of parsed.paths) expect(d).toMatch(/^M[-\d.]+ [-\d.]+Q.+Z$/);

  await page.getByRole('button', { name: 'Clear' }).click();
  await expect(status).toHaveText('Nothing drawn yet');
  await expect(page.getByRole('button', { name: 'Download SVG' })).toBeDisabled();
  watch.assertClean();
});

type Fired = readonly [type: string, pointer: number, x: number, y: number];

/**
 * Touch Pointer Events fired at the surface, as fractions of its box. They
 * reach the tool's handlers as a browser's own would, but they do not pass
 * through the browser's touch handling (`touch-action`, scrolling).
 */
async function fire(surface: Locator, events: readonly Fired[]) {
  await surface.evaluate((element, list) => {
    const rect = element.getBoundingClientRect();
    for (const [type, pointerId, x, y] of list) {
      const down = type === 'pointerdown' || type === 'pointermove';
      element.dispatchEvent(
        new PointerEvent(type, {
          pointerId,
          pointerType: 'touch',
          isPrimary: pointerId === list[0]![1],
          bubbles: true,
          cancelable: true,
          buttons: down ? 1 : 0,
          pressure: down ? 0.5 : 0,
          clientX: rect.left + x * rect.width,
          clientY: rect.top + y * rect.height,
        }),
      );
    }
  }, events);
}

async function savedSvg(page: Page): Promise<string> {
  const svg = await savedFile(page, () =>
    page.getByRole('button', { name: 'Download SVG' }).click(),
  );
  return svg.bytes.toString('utf8');
}

/** The SVG's viewBox: the ink plus its margin, in the drawing's units (1000 × 400 across the surface). */
function viewBoxOf(svg: string) {
  const [x = NaN, y = NaN, width = NaN, height = NaN] = (/viewBox="([^"]+)"/.exec(svg)?.[1] ?? '')
    .split(' ')
    .map(Number);
  return { x, y, width, height, right: x + width, bottom: y + height };
}

/** The canvas's pixel size against its size on screen, and how many of its pixels hold ink. */
async function canvasState(surface: Locator) {
  return surface.evaluate((element) => {
    const canvas = element as HTMLCanvasElement;
    const data = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height).data;
    let ink = 0;
    for (let i = 3; i < data.length; i += 4) if (data[i]! > 0) ink += 1;
    return {
      width: canvas.width,
      height: canvas.height,
      expectedWidth: Math.min(
        4096,
        Math.round(canvas.clientWidth * Math.min(3, window.devicePixelRatio || 1)),
      ),
      shown: canvas.clientWidth / canvas.clientHeight,
      ink,
    };
  });
}

test('draws a mouse stroke by its speed, not by the constant pressure a mouse reports', async ({
  page,
  hasTouch,
}) => {
  test.skip(hasTouch, 'A phone has no mouse.');
  await openTool(page, 'image/signature-generator');
  const surface = page.getByRole('img', { name: /Signature drawing area/ });
  const box = (await surface.boundingBox())!;
  const y = box.y + 0.5 * box.height;
  await page.mouse.move(box.x + 0.2 * box.width, y);
  await page.mouse.down();
  for (let i = 1; i <= 20; i += 1) {
    await page.mouse.move(box.x + (0.2 + i * 0.02) * box.width, y);
    await page.waitForTimeout(20);
  }
  await page.mouse.up();
  await expect(page.getByRole('status').filter({ hasText: /drawn/ })).toHaveText('1 stroke drawn');
  // Thickness 4 is a pen 7 units wide, kept 12 units clear on each side. Drawn by speed, a
  // stroke starts at rest, at its full width; drawn by a mouse's 0.5 it would be 4.7 wide.
  expect(viewBoxOf(await savedSvg(page)).height).toBeCloseTo(7 + 2 * 12, 1);
});

test('a cancelled touch ends its stroke where it was, and a second finger draws nothing', async ({
  page,
}) => {
  const watch = watchPage(page);
  await openTool(page, 'image/signature-generator');
  const surface = page.getByRole('img', { name: /Signature drawing area/ });
  const status = page.getByRole('status').filter({ hasText: /drawn/ });

  // `touch-action: none` on the surface only, so the page still scrolls everywhere else.
  const touchActions = await surface.evaluate((element) => {
    const above: string[] = [];
    for (let at = element.parentElement; at; at = at.parentElement) {
      above.push(getComputedStyle(at).touchAction);
    }
    return { surface: getComputedStyle(element).touchAction, above: [...new Set(above)] };
  });
  expect(touchActions).toEqual({ surface: 'none', above: ['auto'] });

  await fire(surface, [
    ['pointerdown', 11, 0.1, 0.3],
    ['pointermove', 11, 0.15, 0.35],
    ['pointermove', 11, 0.2, 0.4],
    ['pointermove', 11, 0.25, 0.45],
    // The browser takes the touch over: the stroke ends where the finger was.
    ['pointercancel', 11, 0.9, 0.9],
    ['pointermove', 11, 0.95, 0.95],
    ['pointerup', 11, 0.95, 0.95],
  ]);
  await expect(status).toHaveText('1 stroke drawn');
  // Drawn from 100 to 250 units across, 120 to 180 down: no line out to where it was cancelled.
  let view = viewBoxOf(await savedSvg(page));
  expect(view.right).toBeLessThan(300);
  expect(view.bottom).toBeLessThan(220);

  // A second finger on the surface while the first draws joins nothing and draws nothing.
  await fire(surface, [
    ['pointerdown', 12, 0.1, 0.6],
    ['pointerdown', 13, 0.8, 0.9],
    ['pointermove', 12, 0.15, 0.65],
    ['pointermove', 13, 0.85, 0.95],
    ['pointermove', 12, 0.2, 0.7],
    ['pointermove', 13, 0.9, 0.95],
    ['pointerup', 13, 0.9, 0.95],
    ['pointerup', 12, 0.2, 0.7],
  ]);
  await expect(status).toHaveText('2 strokes drawn');
  view = viewBoxOf(await savedSvg(page));
  expect(view.right).toBeLessThan(300);
  expect(view.bottom).toBeLessThan(320);
  watch.assertClean();
});

test('the page scrolls under a finger outside the drawing area, and not on it', async ({
  page,
  hasTouch,
  browserName,
}) => {
  test.skip(!hasTouch || browserName !== 'chromium', 'Only Chromium lets a test move a finger.');
  await openTool(page, 'image/signature-generator');
  const surface = page.getByRole('img', { name: /Signature drawing area/ });
  const viewport = page.viewportSize()!;
  const scrolled = () => page.evaluate(() => window.scrollY);
  const upwards = (x: number, y: number) =>
    Array.from({ length: 12 }, (_, i) => ({ x, y: y - i * 20 }));

  await surface.scrollIntoViewIfNeeded();
  const box = (await surface.boundingBox())!;
  const before = await scrolled();
  await touchDrag(page, upwards(box.x + box.width / 2, box.y + box.height - 4).slice(0, 6));
  await expect(page.getByRole('status').filter({ hasText: /drawn/ })).toHaveText('1 stroke drawn');
  expect(await scrolled()).toBe(before);

  const start = { x: 24, y: viewport.height - 40 };
  const there = await page.evaluate(
    ({ x, y }) => document.elementFromPoint(x, y)?.localName,
    start,
  );
  expect(there).not.toBe('canvas');
  await touchDrag(page, upwards(start.x, start.y));
  await expect.poll(scrolled).toBeGreaterThan(before + 50);
});

test('keeps the drawing, its proportions and its history through a resize or a turned phone', async ({
  page,
  hasTouch,
}) => {
  const watch = watchPage(page);
  await openTool(page, 'image/signature-generator');
  const surface = page.getByRole('img', { name: /Signature drawing area/ });
  const status = page.getByRole('status').filter({ hasText: /drawn/ });
  await fire(surface, [
    ['pointerdown', 21, 0.1, 0.5],
    ...WAVE.map((p) => ['pointermove', 21, p.x, p.y] as const),
    ['pointerup', 21, 0.56, 0.5],
    ['pointerdown', 22, 0.75, 0.4],
    ['pointerup', 22, 0.75, 0.4],
  ]);
  await expect(status).toHaveText('2 strokes drawn');
  const drawn = await savedSvg(page);
  const wide = await canvasState(surface);
  expect(wide.ink).toBeGreaterThan(0);

  const viewport = page.viewportSize()!;
  await page.setViewportSize(
    hasTouch
      ? { width: viewport.height, height: viewport.width }
      : { width: 600, height: viewport.height },
  );
  await expect.poll(async () => (await canvasState(surface)).width).not.toBe(wide.width);
  const turned = await canvasState(surface);
  expect(turned.width).toBe(turned.expectedWidth);
  expect(turned.width / turned.height).toBeCloseTo(2.5, 2);
  expect(turned.shown).toBeCloseTo(2.5, 1);
  expect(turned.ink).toBeGreaterThan(0);
  await expect(status).toHaveText('2 strokes drawn');
  // The same drawing in the same units: the export is unchanged.
  expect(await savedSvg(page)).toBe(drawn);

  // A stroke after the turn lands where the finger is: the middle of the surface.
  await fire(surface, [
    ['pointerdown', 23, 0.5, 0.5],
    ['pointerup', 23, 0.5, 0.5],
  ]);
  await expect(status).toHaveText('3 strokes drawn');
  const lastPath = /<path[^>]* d="M([-\d.]+) ([-\d.]+)[^"]*"\/>\s*<\/svg>/.exec(
    await savedSvg(page),
  );
  expect(Number(lastPath?.[1])).toBeCloseTo(500, -1);
  expect(Number(lastPath?.[2])).toBeCloseTo(200, -1);

  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(status).toHaveText('2 strokes drawn');
  expect(await savedSvg(page)).toBe(drawn);
  await page.getByRole('button', { name: 'Redo' }).click();
  await expect(status).toHaveText('3 strokes drawn');
  await page.getByRole('button', { name: 'Clear' }).click();
  await expect(status).toHaveText('Nothing drawn yet');
  await expect.poll(async () => (await canvasState(surface)).ink).toBe(0);
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(status).toHaveText('3 strokes drawn');
  await expect.poll(async () => (await canvasState(surface)).ink).toBeGreaterThan(0);
  watch.assertClean();
});

test('fills a stroke that crosses itself and doubles back with no hole and no double coat', async ({
  page,
}) => {
  await openTool(page, 'image/signature-generator');
  const surface = page.getByRole('img', { name: /Signature drawing area/ });
  const vary = page.getByLabel('Vary the width');
  await vary.click();
  await expect(vary).not.toBeChecked();
  // Most of a figure eight, through the middle of the surface twice, then out to the right
  // and straight back over itself, one drawing unit lower.
  const eight = Array.from({ length: 60 }, (_, i) => {
    const t = -0.5 + ((Math.PI + 1) * i) / 59;
    return { x: 0.45 + 0.25 * Math.sin(t), y: 0.5 + 0.3 * Math.sin(2 * t) };
  });
  const tail = eight[eight.length - 1]!;
  const out = Array.from({ length: 30 }, (_, i) => ({
    x: tail.x + (0.5 - tail.x) * (i / 29),
    y: 0.75,
  }));
  const back = Array.from({ length: 20 }, (_, i) => ({ x: 0.5 - 0.01 * i, y: 0.7525 }));
  const line = [...eight, ...out, ...back];
  await fire(surface, [
    ['pointerdown', 31, line[0]!.x, line[0]!.y],
    ...line.slice(1).map((p) => ['pointermove', 31, p.x, p.y] as const),
    ['pointerup', 31, 0.31, 0.7525],
  ]);
  await expect(page.getByRole('status').filter({ hasText: /drawn/ })).toHaveText('1 stroke drawn');
  const svg = await savedSvg(page);
  expect(svg).not.toContain('fill-rule');

  // The file as a browser draws it, in a half-transparent ink, 4 pixels to a drawing unit.
  const seen = await page.evaluate(async (text) => {
    const faint = text.replace(/fill="(#[0-9a-f]{6})"/g, 'fill="$1" fill-opacity="0.5"');
    const [left = 0, top = 0, width = 0, height = 0] = (/viewBox="([^"]+)"/.exec(text)?.[1] ?? '')
      .split(' ')
      .map(Number);
    const canvas = document.createElement('canvas');
    canvas.width = Math.ceil(width * 4);
    canvas.height = Math.ceil(height * 4);
    const image = new Image();
    const url = URL.createObjectURL(new Blob([faint], { type: 'image/svg+xml' }));
    image.src = url;
    await image.decode();
    const context = canvas.getContext('2d')!;
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    URL.revokeObjectURL(url);
    const data = context.getImageData(0, 0, canvas.width, canvas.height).data;
    const alphaAt = (x: number, y: number) =>
      data[(Math.round((y - top) * 4) * canvas.width + Math.round((x - left) * 4)) * 4 + 3]!;
    let most = 0;
    for (let i = 3; i < data.length; i += 4) most = Math.max(most, data[i]!);
    return {
      most,
      crossing: alphaAt(450, 200),
      doubled: alphaAt(420, 300.5),
      bend: alphaAt(499, 300.5),
    };
  }, svg);
  // Painted once everywhere: half-transparent, where the line crosses itself and where it
  // runs back over itself as much as anywhere else.
  expect(seen.most).toBeLessThanOrEqual(130);
  expect(seen.crossing).toBeGreaterThanOrEqual(125);
  expect(seen.doubled).toBeGreaterThanOrEqual(125);
  expect(seen.bend).toBeGreaterThanOrEqual(125);
});
