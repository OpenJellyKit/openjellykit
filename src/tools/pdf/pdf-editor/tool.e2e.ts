import { createRequire } from 'node:module';
import path from 'node:path';
import type { Page } from '@playwright/test';
import {
  decodePDFRawStream,
  degrees,
  PDFArray,
  PDFDict,
  PDFDocument,
  PDFName,
  PDFRawStream,
  StandardFonts,
} from 'pdf-lib';
import { makeProtectedPdf } from '@e2e/page-grid';
import {
  expect,
  expectAccessible,
  expectNoSidewaysScroll,
  openTool,
  savedFile,
  test,
} from '@e2e/support';

type Seen = { text: string; x: number; y: number; angle: number };

/**
 * The text pdf.js reads from each page of a saved file, with where each piece is shown, in
 * points from the shown page's top left: the reader the site itself uses, in Node.
 */
async function shownText(bytes: Uint8Array): Promise<Seen[][]> {
  // eslint-disable-next-line no-restricted-syntax -- the test reads the saved file in Node, not in the page.
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const fonts = path.join(
    path.dirname(createRequire(import.meta.url).resolve('pdfjs-dist/package.json')),
    'standard_fonts',
    path.sep,
  );
  const pdf = await pdfjs.getDocument({
    data: new Uint8Array(bytes),
    useSystemFonts: false,
    standardFontDataUrl: fonts,
  }).promise;
  try {
    const pages: Seen[][] = [];
    for (let number = 1; number <= pdf.numPages; number += 1) {
      const page = await pdf.getPage(number);
      const viewport = page.getViewport({ scale: 1 });
      const content = await page.getTextContent();
      const items: Seen[] = [];
      for (const item of content.items) {
        if (!('str' in item) || item.str.trim() === '') continue;
        const [a, b, , , x, y] = pdfjs.Util.transform(viewport.transform, item.transform) as [
          number,
          number,
          number,
          number,
          number,
          number,
        ];
        items.push({ text: item.str.trim(), x, y, angle: (Math.atan2(b, a) * 180) / Math.PI });
      }
      pages.push(items);
    }
    return pages;
  } finally {
    await pdf.loadingTask.destroy();
  }
}

const words = (items: Seen[]) => items.map((item) => item.text);

/** Everything a page's content streams say, decoded, in order. */
function contentOf(pdf: PDFDocument, index: number): string {
  const contents = pdf.getPage(index).node.Contents();
  const parts = contents instanceof PDFArray ? contents.asArray() : [];
  let text = '';
  for (const part of parts) {
    const stream = pdf.context.lookup(part);
    if (stream instanceof PDFRawStream) {
      text += `${Buffer.from(decodePDFRawStream(stream).decode()).toString('latin1')}\n`;
    }
  }
  return text;
}

/** How many pictures each page of a PDF draws. */
function picturesPerPage(pdf: PDFDocument): number[] {
  return pdf.getPages().map((page) => {
    const objects = page.node.Resources()?.lookupMaybe(PDFName.of('XObject'), PDFDict);
    return (objects?.entries() ?? []).filter(([, ref]) => {
      const target = pdf.context.lookup(ref);
      return (
        target instanceof PDFRawStream &&
        target.dict.get(PDFName.of('Subtype')) === PDFName.of('Image')
      );
    }).length;
  });
}

async function memo(
  pages: { size: [number, number]; rotate?: number; crop?: [number, number, number, number] }[],
): Promise<Buffer> {
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  for (const [index, spec] of pages.entries()) {
    const page = pdf.addPage(spec.size);
    page.drawText(`Memo page ${index + 1}`, { x: 40, y: spec.size[1] - 60, size: 16, font });
    if (spec.rotate) page.setRotation(degrees(spec.rotate));
    if (spec.crop) page.setCropBox(...spec.crop);
  }
  return Buffer.from(await pdf.save());
}

async function open(page: Page, name: string, buffer: Buffer) {
  await page
    .locator('[data-tool] input[type="file"]')
    .setInputFiles({ name, mimeType: 'application/pdf', buffer });
}

async function openSample(page: Page) {
  await openTool(page, 'pdf/pdf-editor');
  await page.getByRole('button', { name: 'Try a sample PDF' }).click();
  await shown(page, 1);
}

const shown = (page: Page, number: number) =>
  expect(page.locator(`[data-stage][data-stage-page="${number}"]`)).toBeVisible({
    timeout: 30_000,
  });
/** The paper itself, inside the stage's border: what an edit's position is a share of. */
const paper = (page: Page) => page.locator('[data-stage-layer]');
const marks = (page: Page) => page.locator('[data-stage-mark]');
const edit = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
/** An edit's own rectangle on the page. Its button is never under 24 px, so can be larger. */
const markOf = (page: Page, name: string) =>
  page.locator('[data-stage-mark]').filter({ has: edit(page, name) });
const summary = (page: Page) => page.locator('[data-summary]');
const TOOLS = {
  select: 'Select and move',
  text: 'Text: click the page to type',
  highlight: 'Highlight: drag across the page',
  draw: 'Draw freehand',
  shape: 'Shape: drag to draw one',
  whiteout: 'Whiteout: drag to cover an area',
};
const tool = (page: Page, name: keyof typeof TOOLS) =>
  page.getByRole('button', { name: TOOLS[name], exact: true });

type Spot = readonly [x: number, y: number];

/**
 * Brings the part of the paper that holds these spots (shares of it) to the middle of the
 * screen, clear of the header, and gives the paper's box. A page can be taller than the screen.
 */
async function reveal(page: Page, ...spots: Spot[]) {
  const sheet = paper(page);
  const heights = spots.map(([, y]) => y);
  await sheet.evaluate(
    (element, [low, high]) => {
      const rect = element.getBoundingClientRect();
      const middle = rect.top + (rect.height * (low! + high!)) / 2;
      window.scrollBy({ top: middle - window.innerHeight / 2, behavior: 'instant' });
    },
    [Math.min(...heights), Math.max(...heights)],
  );
  const box = await sheet.boundingBox();
  if (!box) throw new Error('the paper has no box');
  return box;
}

/** Drags across the paper, between two points given as shares of it. */
async function drag(page: Page, from: Spot, to: Spot, via: Spot[] = []) {
  const box = await reveal(page, from, to, ...via);
  const at = ([x, y]: Spot) => [box.x + x * box.width, box.y + y * box.height] as const;
  await page.mouse.move(...at(from));
  await page.mouse.down();
  for (const point of via) await page.mouse.move(...at(point), { steps: 2 });
  await page.mouse.move(...at(to), { steps: 4 });
  await page.mouse.up();
}

async function click(page: Page, spot: Spot) {
  const box = await reveal(page, spot);
  await page.mouse.click(box.x + spot[0] * box.width, box.y + spot[1] * box.height);
}

/** Where an edit sits on the paper, as shares of it. */
async function placeOf(page: Page, name: string) {
  const sheet = (await paper(page).boundingBox())!;
  const box = (await markOf(page, name).boundingBox())!;
  return {
    x: (box.x - sheet.x) / sheet.width,
    y: (box.y - sheet.y) / sheet.height,
    width: box.width / sheet.width,
    height: box.height / sheet.height,
  };
}

async function save(page: Page, name: string) {
  await page.getByRole('button', { name: 'Download edited PDF' }).click();
  const button = page.getByRole('button', { name: new RegExp(`^Save ${name}`) });
  await expect(button).toBeVisible({ timeout: 60_000 });
  return savedFile(page, () => button.click());
}

test('the sample is edited with every tool across two pages and the copy holds it all', async ({
  page,
}) => {
  await openSample(page);
  await expect(summary(page)).toHaveText(
    'No edits yet. Pick a tool above, then click or drag on the page.',
  );
  await expect(page.getByRole('button', { name: 'Download edited PDF' })).toBeDisabled();
  await expect(tool(page, 'select')).toHaveAttribute('aria-pressed', 'true');

  // A highlight is dragged out; the highlighter stays in hand for the next line.
  await tool(page, 'highlight').click();
  await drag(page, [0.11, 0.245], [0.56, 0.268]);
  await expect(edit(page, 'Highlight 1')).toBeVisible();
  await expect(tool(page, 'highlight')).toHaveAttribute('aria-pressed', 'true');
  await expect(summary(page)).toHaveText('1 edit across 1 page');
  const band = await placeOf(page, 'Highlight 1');
  expect(band.x).toBeCloseTo(0.11, 2);
  expect(band.width).toBeCloseTo(0.45, 2);

  // A whiteout box covers the old total; the tool goes back to Select with the box selected.
  await tool(page, 'whiteout').click();
  await drag(page, [0.112, 0.462], [0.32, 0.487]);
  await expect(edit(page, 'Whiteout 1')).toBeVisible();
  await expect(tool(page, 'select')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('[data-selected-label]')).toHaveText('Whiteout 1');

  // Text is typed on top of the cover: a click on the box does not pick the box up.
  await tool(page, 'text').click();
  await click(page, [0.13, 0.4745]);
  const field = page.getByRole('textbox', { name: 'Text 1: type here' });
  await expect(field).toBeFocused();
  await page.keyboard.type('Total: 825.00');
  await page.keyboard.press('Escape');
  await expect(field).toHaveCount(0);
  await expect(edit(page, 'Text 1')).toBeFocused();
  await expect(markOf(page, 'Text 1').locator('text')).toHaveText('Total: 825.00');
  const cover = await placeOf(page, 'Whiteout 1');
  const typed = await placeOf(page, 'Text 1');
  expect(typed.x).toBeGreaterThan(cover.x);
  expect(typed.y).toBeGreaterThan(cover.y - 0.005);
  expect(typed.y + typed.height).toBeLessThan(cover.y + cover.height + 0.005);

  // An arrow, then a rectangle.
  await tool(page, 'shape').click();
  await page.getByText('Arrow', { exact: true }).click();
  await drag(page, [0.7, 0.36], [0.45, 0.415]);
  await expect(edit(page, 'Arrow 1')).toBeVisible();
  await tool(page, 'shape').click();
  await page.getByText('Rectangle', { exact: true }).click();
  await drag(page, [0.1, 0.4], [0.42, 0.44]);
  await expect(edit(page, 'Rectangle 1')).toBeFocused();
  await expect(summary(page)).toHaveText('5 edits across 1 page');
  await expect(page.locator('[data-page-edits]')).toHaveText('5 edits');

  // Undo and redo, by button and by key.
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(edit(page, 'Rectangle 1')).toHaveCount(0);
  await expect(summary(page)).toHaveText('4 edits across 1 page');
  await page.getByRole('button', { name: 'Redo', exact: true }).click();
  await expect(edit(page, 'Rectangle 1')).toBeVisible();
  await edit(page, 'Rectangle 1').focus();
  await page.keyboard.press('Control+z');
  await expect(edit(page, 'Rectangle 1')).toHaveCount(0);
  await page.keyboard.press('Control+Shift+z');
  await expect(edit(page, 'Rectangle 1')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Redo', exact: true })).toBeDisabled();

  // The second page has its own edits: a line drawn freehand.
  await page.getByRole('button', { name: 'Next page' }).click();
  await shown(page, 2);
  await expect(marks(page)).toHaveCount(0);
  await tool(page, 'draw').click();
  await drag(
    page,
    [0.2, 0.5],
    [0.6, 0.5],
    Array.from({ length: 16 }, (_, step): Spot => [
      0.2 + step * 0.025,
      0.5 + 0.02 * Math.sin(step),
    ]),
  );
  await expect(edit(page, 'Drawing 1')).toBeVisible();
  await expect(tool(page, 'draw')).toHaveAttribute('aria-pressed', 'true');
  await expect(summary(page)).toHaveText('6 edits across 2 pages');
  const pages = page.getByRole('combobox', { name: 'Go to page' });
  await expect(pages.locator('option')).toHaveText([
    'Page 1 of 2 · 5 edits',
    'Page 2 of 2 · 1 edit',
  ]);

  // Going back shows the first page's edits again: each page keeps its own.
  await pages.selectOption('1');
  await shown(page, 1);
  await expect(marks(page)).toHaveCount(5);
  const where = await placeOf(page, 'Text 1');

  const saved = await save(page, 'sample-project-brief-edited.pdf');
  expect(saved.name).toBe('sample-project-brief-edited.pdf');
  await expect(page.getByText('Edited: 6 edits on 2 pages')).toBeVisible();
  const pdf = await PDFDocument.load(saved.bytes);
  expect(pdf.getPageCount()).toBe(2);

  // Everything the pages said is still text, and the typed line is text too, where it was put.
  const [first, second] = await shownText(saved.bytes);
  expect(words(first!)).toEqual(
    expect.arrayContaining([
      'Project Brief',
      'Volunteers meet at the north gate at 9:00 in the morning.',
      'Total: 852.00',
      'Total: 825.00',
    ]),
  );
  expect(words(second!)).toEqual(expect.arrayContaining(['Planting Plan', 'Page 2 of 2']));
  const total = first!.find((item) => item.text === 'Total: 825.00')!;
  // The box's corner on screen, plus its padding and the first baseline, on a 612 × 792 page.
  expect(Math.abs(total.x - (where.x * 612 + 3))).toBeLessThan(1.5);
  expect(Math.abs(total.y - (where.y * 792 + 2 + 0.95 * 12))).toBeLessThan(1.5);
  expect(Math.abs(total.angle)).toBeLessThan(0.01);

  // The highlight darkens what is under it; the shapes are paths, not pictures.
  const states = pdf.getPage(0).node.Resources()!.lookup(PDFName.of('ExtGState'), PDFDict);
  const blends = states
    .entries()
    .map(([, value]) => pdf.context.lookup(value, PDFDict).get(PDFName.of('BM'))?.toString());
  expect(blends).toEqual(['/Multiply']);
  expect(picturesPerPage(pdf)).toEqual([0, 0]);
  const drawn = contentOf(pdf, 0);
  // The cover is filled before the line typed on it is written.
  const coverAt = drawn.indexOf('1 1 1 rg');
  expect(coverAt).toBeGreaterThan(0);
  expect(drawn.indexOf('Tj', coverAt)).toBeGreaterThan(coverAt);
  // A curve for the drawn line on page two.
  expect(contentOf(pdf, 1)).toMatch(/ c\n[\s\S]*\bS\b/);
});

test('edits are made, moved, restyled and removed from the keyboard', async ({ page }) => {
  await openTool(page, 'pdf/pdf-editor');
  await open(page, 'memo.pdf', await memo([{ size: [400, 300] }]));
  await shown(page, 1);

  // A shape lands mid-page without a pointer, with the keyboard on it.
  await tool(page, 'shape').click();
  await page.getByRole('button', { name: 'Add to page' }).click();
  const box = edit(page, 'Rectangle 1');
  await expect(box).toBeFocused();
  await box.evaluate((element) => element.scrollIntoView({ block: 'center' }));
  const before = (await markOf(page, 'Rectangle 1').boundingBox())!;
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Shift+ArrowDown');
  const moved = (await markOf(page, 'Rectangle 1').boundingBox())!;
  expect(moved.x).toBeGreaterThan(before.x);
  expect(moved.y).toBeGreaterThan(before.y);
  expect(moved.width).toBeCloseTo(before.width, 0);
  await page.keyboard.press('Alt+Shift+ArrowRight');
  expect((await markOf(page, 'Rectangle 1').boundingBox())!.width).toBeGreaterThan(moved.width);

  // Its style is changed where it stands: colour, fill, and into an ellipse.
  const outline = markOf(page, 'Rectangle 1').locator('path');
  await expect(outline).toHaveAttribute('stroke', '#d92d20');
  await page.getByRole('radiogroup', { name: 'Outline colour' }).getByTitle('Blue').click();
  await expect(outline).toHaveAttribute('stroke', '#1d4ed8');
  await expect(outline).toHaveAttribute('fill', 'none');
  await page.getByRole('button', { name: 'Fill the shape' }).click();
  await expect(outline).toHaveAttribute('fill', '#fde68a');
  await page.getByText('Ellipse', { exact: true }).click();
  await expect(edit(page, 'Ellipse 1')).toBeVisible();
  await expect(edit(page, 'Rectangle 1')).toHaveCount(0);
  await expect(markOf(page, 'Ellipse 1').locator('path')).toHaveAttribute('d', / C /);

  // Delete removes it and leaves the keyboard on the page.
  await edit(page, 'Ellipse 1').focus();
  await page.keyboard.press('Delete');
  await expect(marks(page)).toHaveCount(0);
  await expect(summary(page)).toContainText('No edits yet');

  // Text: placed, typed on two lines, reopened with Enter, restyled.
  await tool(page, 'text').click();
  await page.getByRole('button', { name: 'Add to page' }).click();
  const field = page.getByRole('textbox', { name: 'Text 1: type here' });
  await expect(field).toBeFocused();
  await page.keyboard.type('Hello');
  await page.keyboard.press('Enter');
  await page.keyboard.type('World');
  await page.keyboard.press('Escape');
  const note = edit(page, 'Text 1');
  await expect(note).toBeFocused();
  await expect(markOf(page, 'Text 1').locator('text')).toHaveText(['Hello', 'World']);
  await page.keyboard.press('Enter');
  await expect(field).toBeFocused();
  await page.keyboard.type('!');
  await page.keyboard.press('Escape');
  await expect(markOf(page, 'Text 1').locator('text')).toHaveText(['Hello', 'World!']);
  // All that typing is one step back, and one step forward again.
  await page.keyboard.press('Control+z');
  await expect(markOf(page, 'Text 1').locator('text')).toHaveText(['Hello', 'World']);
  await page.keyboard.press('Control+Shift+z');
  await expect(markOf(page, 'Text 1').locator('text')).toHaveText(['Hello', 'World!']);

  await note.focus();
  const small = (await markOf(page, 'Text 1').boundingBox())!;
  await page.getByRole('combobox', { name: 'Text size' }).selectOption('24');
  await expect
    .poll(async () => (await markOf(page, 'Text 1').boundingBox())!.height)
    .toBeGreaterThan(small.height * 1.8);
  await page.getByRole('button', { name: 'Bold', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Bold', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await page.getByRole('combobox', { name: 'Font' }).selectOption('serif');
  await expect(markOf(page, 'Text 1').locator('text').first()).toHaveAttribute(
    'font-weight',
    '700',
  );

  // A text box left empty is not an edit: it goes when the typing ends. Escape first lets go
  // of the box that is selected, and the bar offers a new one again.
  await note.focus();
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Add to page' }).click();
  await expect(page.getByRole('textbox', { name: 'Text 2: type here' })).toBeFocused();
  await expect(marks(page)).toHaveCount(2);
  await page.keyboard.press('Escape');
  await expect(marks(page)).toHaveCount(1);
  await expect(summary(page)).toHaveText('1 edit across 1 page');

  // A cover, then the page is cleared in one step, and brought back in one.
  await tool(page, 'whiteout').click();
  await page.getByRole('button', { name: 'Add to page' }).click();
  await expect(edit(page, 'Whiteout 1')).toBeFocused();
  await expectAccessible(page, 'the editor with a text box and a cover on the page');
  await expectNoSidewaysScroll(page, 'the editor with edits');
  await page.getByRole('button', { name: 'Clear this page' }).click();
  await expect(marks(page)).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Clear this page' })).toBeDisabled();
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(marks(page)).toHaveCount(2);

  const saved = await save(page, 'memo-edited.pdf');
  const pdf = await PDFDocument.load(saved.bytes);
  const [only] = await shownText(saved.bytes);
  expect(words(only!)).toEqual(['Memo page 1', 'Hello', 'World!']);
  const fonts = pdf.getPage(0).node.Resources()!.lookup(PDFName.of('Font'), PDFDict);
  const named = fonts
    .entries()
    .map(([, ref]) => pdf.context.lookup(ref, PDFDict).get(PDFName.of('BaseFont'))?.toString());
  expect(named).toContain('/Times-Bold');
});

test('a text box is dragged, tapped open and typed into where it stands', async ({ page }) => {
  await openTool(page, 'pdf/pdf-editor');
  await open(page, 'memo.pdf', await memo([{ size: [400, 300] }]));
  await shown(page, 1);
  await tool(page, 'text').click();
  await click(page, [0.3, 0.5]);
  await page.keyboard.type('Move me');
  // A click on the paper ends the typing and, with the text tool, starts the next box there.
  await click(page, [0.3, 0.8]);
  await expect(page.getByRole('textbox', { name: 'Text 2: type here' })).toBeFocused();
  await page.keyboard.type('Second');
  await page.keyboard.press('Escape');
  await expect(marks(page)).toHaveCount(2);

  // With Select in hand, a drag moves a box; the other one stays.
  await tool(page, 'select').click();
  const sheet = await reveal(page, [0.3, 0.1], [0.3, 0.8]);
  const from = (await markOf(page, 'Text 1').boundingBox())!;
  const stay = (await markOf(page, 'Text 2').boundingBox())!;
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(from.x + from.width / 2 + 50, from.y + from.height / 2 - 30, { steps: 5 });
  await page.mouse.up();
  const to = (await markOf(page, 'Text 1').boundingBox())!;
  expect(to.x).toBeCloseTo(from.x + 50, 0);
  expect(to.y).toBeCloseTo(from.y - 30, 0);
  expect((await markOf(page, 'Text 2').boundingBox())!.y).toBeCloseTo(stay.y, 0);
  await expect(edit(page, 'Text 1')).toHaveAttribute('aria-pressed', 'true');

  // A tap on the box that is already selected opens it; the words go in at the end.
  await page.mouse.click(to.x + to.width / 2, to.y + to.height / 2);
  const field = page.getByRole('textbox', { name: 'Text 1: type here' });
  await expect(field).toBeFocused();
  await expect(field).toHaveValue('Move me');
  await page.keyboard.type(' now');
  // A click on empty paper ends the typing; with Select in hand nothing new is made.
  await page.mouse.click(sheet.x + sheet.width * 0.9, sheet.y + sheet.height * 0.1);
  await expect(field).toHaveCount(0);
  await expect(marks(page)).toHaveCount(2);
  await expect(markOf(page, 'Text 1').locator('text')).toHaveText('Move me now');

  // "Remove" in the bar takes the selected one.
  await edit(page, 'Text 2').focus();
  await page.getByRole('button', { name: 'Remove Text 2' }).click();
  await expect(marks(page)).toHaveCount(1);
});

test('edits land where they were put on a turned, cropped page', async ({ page }) => {
  await openTool(page, 'pdf/pdf-editor');
  // Shown a quarter turn round, through a crop box that does not start at the origin.
  await open(
    page,
    'turned.pdf',
    await memo([{ size: [400, 300], rotate: 90, crop: [20, 30, 300, 200] }]),
  );
  await shown(page, 1);
  const sheet = (await paper(page).boundingBox())!;
  // The page is shown 200 points wide and 300 high.
  expect(sheet.height / sheet.width).toBeCloseTo(1.5, 1);

  await tool(page, 'text').click();
  await click(page, [0.3, 0.4]);
  await page.keyboard.type('Turned');
  await page.keyboard.press('Escape');
  await tool(page, 'shape').click();
  await drag(page, [0.2, 0.6], [0.8, 0.8]);
  await expect(edit(page, 'Rectangle 1')).toBeVisible();
  const where = await placeOf(page, 'Text 1');
  const frame = await placeOf(page, 'Rectangle 1');
  expect(frame.x).toBeCloseTo(0.2, 2);
  expect(frame.y).toBeCloseTo(0.6, 2);

  const saved = await save(page, 'turned-edited.pdf');
  const pdf = await PDFDocument.load(saved.bytes);
  expect(pdf.getPage(0).getRotation().angle).toBe(90);
  const [only] = await shownText(saved.bytes);
  const turned = only!.find((item) => item.text === 'Turned')!;
  // Upright as the page is shown, at the spot that was clicked.
  expect(Math.abs(turned.angle)).toBeLessThan(0.01);
  expect(Math.abs(turned.x - (where.x * 200 + 3))).toBeLessThan(1.5);
  expect(Math.abs(turned.x - 0.3 * 200)).toBeLessThan(2.5);
  expect(Math.abs(turned.y - (where.y * 300 + 2 + 0.95 * 12))).toBeLessThan(1.5);
  // The rectangle's outline, in the shown page's own points: one inside each edge.
  expect(contentOf(pdf, 0)).toMatch(/0 1 -1 0 320 30 cm/);
  const corner = /(\S+) (\S+) m\n(\S+) (\S+) l\n(\S+) (\S+) l\n(\S+) (\S+) l\nh/.exec(
    contentOf(pdf, 0),
  )!;
  expect(Number(corner[1])).toBeCloseTo(frame.x * 200 + 1, 0);
  expect(Number(corner[2])).toBeCloseTo(frame.y * 300 + 1, 0);
  expect(Number(corner[5])).toBeCloseTo((frame.x + frame.width) * 200 - 1, 0);
  expect(Number(corner[6])).toBeCloseTo((frame.y + frame.height) * 300 - 1, 0);
});

test('zooming changes the size of the page, never where an edit is on it', async ({ page }) => {
  await openSample(page);
  await tool(page, 'highlight').click();
  await drag(page, [0.05, 0.3], [0.3, 0.34]);
  const fitted = await placeOf(page, 'Highlight 1');
  const zoom = page.locator('[data-zoom]');
  const fit = page.getByRole('button', { name: 'Fit the page to the width' });
  await expect(fit).toHaveAttribute('aria-pressed', 'true');

  // At 100% a US Letter page is 816 CSS pixels wide, in a pane that scrolls; the page does not.
  await page.getByRole('button', { name: 'Zoom to 100%' }).click();
  await expect(zoom).toHaveText('100%');
  await expect
    .poll(async () => (await page.locator('[data-stage]').boundingBox())!.width)
    .toBe(816);
  await expectNoSidewaysScroll(page, 'the editor at 100%');
  const actual = await placeOf(page, 'Highlight 1');
  expect(actual.x).toBeCloseTo(fitted.x, 3);
  expect(actual.y).toBeCloseTo(fitted.y, 3);
  expect(actual.width).toBeCloseTo(fitted.width, 3);

  await page.getByRole('button', { name: 'Zoom in' }).click();
  await expect(zoom).toHaveText('125%');
  await page.getByRole('button', { name: 'Zoom out' }).click();
  await page.getByRole('button', { name: 'Zoom out' }).click();
  await expect(zoom).toHaveText('75%');
  await expect
    .poll(async () => (await page.locator('[data-stage]').boundingBox())!.width)
    .toBe(612);
  // An edit made at one zoom is in the same place at another.
  await shown(page, 1);
  await drag(page, [0.05, 0.5], [0.3, 0.54]);
  await expect(edit(page, 'Highlight 2')).toBeVisible();
  const small = await placeOf(page, 'Highlight 2');
  await fit.click();
  await expect(fit).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(async () => (await placeOf(page, 'Highlight 2')).x).toBeCloseTo(small.x, 2);
  expect((await placeOf(page, 'Highlight 2')).width).toBeCloseTo(small.width, 2);
  await expectNoSidewaysScroll(page, 'the editor fitted to its column');
});

test('text the PDF fonts cannot write is saved as a picture, and the tool says so', async ({
  page,
}) => {
  await openTool(page, 'pdf/pdf-editor');
  await open(page, 'memo.pdf', await memo([{ size: [400, 300] }]));
  await shown(page, 1);
  await tool(page, 'text').click();
  await page.getByRole('button', { name: 'Add to page' }).click();
  await page.keyboard.type('Done ✓');
  await page.keyboard.press('Escape');
  await expect(markOf(page, 'Text 1').locator('text')).toHaveText(['Done ', '✓']);

  const saved = await save(page, 'memo-edited.pdf');
  await expect(
    page.getByText('1 piece of text used characters the built-in PDF fonts do not have'),
  ).toBeVisible();
  const pdf = await PDFDocument.load(saved.bytes);
  expect(picturesPerPage(pdf)).toEqual([1]);
  const [only] = await shownText(saved.bytes);
  expect(words(only!)).toEqual(['Memo page 1', 'Done']);
});

test('a protected PDF opens with its password and is saved as pictures with the edits on top', async ({
  page,
}) => {
  await openTool(page, 'pdf/pdf-editor');
  await open(page, 'sealed.pdf', makeProtectedPdf(2, { userPassword: 'open sesame' }));
  const prompt = page.locator('[data-pdf-password]');
  await expect(prompt).toContainText('sealed.pdf is password protected');
  await expect(prompt).toContainText('saved as page pictures with your edits on top');
  await prompt.getByLabel('Password').fill('open sesame');
  await prompt.getByRole('button', { name: 'Open' }).click();
  await shown(page, 1);
  await expect(
    page.getByText('This PDF is protected, so the edited copy is saved as'),
  ).toBeVisible();

  await tool(page, 'text').click();
  await page.getByRole('button', { name: 'Add to page' }).click();
  await page.keyboard.type('Seen');
  await page.keyboard.press('Escape');
  await expect(edit(page, 'Text 1')).toBeVisible();

  const saved = await save(page, 'sealed-edited.pdf');
  // The copy opens without a password; each page is one picture, and the edit is still text.
  const pdf = await PDFDocument.load(saved.bytes);
  expect(pdf.isEncrypted).toBe(false);
  expect(pdf.getPageCount()).toBe(2);
  expect(pdf.getPage(0).getWidth()).toBeCloseTo(281, 0);
  expect(picturesPerPage(pdf)).toEqual([1, 1]);
  expect((await shownText(saved.bytes)).map(words)).toEqual([['Seen'], []]);
  await expect(page.getByText('Saved as page pictures with your edits on top')).toBeVisible();
});

test('a new file starts a new document, and the whiteout note leads to real redaction', async ({
  page,
}) => {
  await openSample(page);
  await tool(page, 'whiteout').click();
  await page.getByRole('button', { name: 'Add to page' }).click();
  await expect(marks(page)).toHaveCount(1);
  await expect(page.getByText('Whiteout covers, it does not remove')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Open Redact PDF' })).toHaveAttribute(
    'href',
    '/pdf/redact-pdf/',
  );

  await open(page, 'memo.pdf', await memo([{ size: [400, 300] }, { size: [400, 300] }]));
  await shown(page, 1);
  await expect(marks(page)).toHaveCount(0);
  await expect(summary(page)).toContainText('No edits yet');
  await expect(page.getByRole('button', { name: 'Undo', exact: true })).toBeDisabled();
  await expect(page.getByRole('combobox', { name: 'Go to page' }).locator('option')).toHaveText([
    'Page 1 of 2',
    'Page 2 of 2',
  ]);
});
