import { createRequire } from 'node:module';
import path from 'node:path';
import type { Locator, Page } from '@playwright/test';
import { decodePDFRawStream, PDFDocument, PDFName, PDFRawStream, StandardFonts } from 'pdf-lib';
import { makeProtectedPdf } from '@e2e/page-grid';
import { expect, expectAccessible, openTool, savedFile, test } from '@e2e/support';

/** The text pdf.js reads from each page: the reader the site itself uses, in Node. */
async function pageTexts(bytes: Uint8Array): Promise<string[]> {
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
    const pages: string[] = [];
    for (let number = 1; number <= pdf.numPages; number += 1) {
      const content = await (await pdf.getPage(number)).getTextContent();
      pages.push(
        content.items
          .map((item) => ('str' in item ? item.str : ''))
          .join(' ')
          .replace(/\s+/g, ' ')
          .trim(),
      );
    }
    return pages;
  } finally {
    await pdf.loadingTask.destroy();
  }
}

/** The bytes of the file and of every stream in it, decoded: anywhere text could be left. */
async function everythingIn(bytes: Uint8Array): Promise<string> {
  const pdf = await PDFDocument.load(bytes, { updateMetadata: false });
  let found = Buffer.from(bytes).toString('latin1');
  for (const [, object] of pdf.context.enumerateIndirectObjects()) {
    if (!(object instanceof PDFRawStream)) continue;
    // A picture's own bytes are a JPEG; they are part of the raw file searched above.
    if (object.dict.get(PDFName.of('Subtype')) === PDFName.of('Image')) continue;
    found += `\n${Buffer.from(decodePDFRawStream(object).decode()).toString('latin1')}`;
  }
  return found;
}

/**
 * Whether a word is anywhere in what `everythingIn` gathered: as it reads, or as the hex digits
 * a PDF writer may store text as (pdf-lib, which makes the fixture, writes it that way).
 */
function holds(all: string, word: string): boolean {
  const hex = Buffer.from(word, 'latin1').toString('hex');
  return all.includes(word) || all.toLowerCase().includes(hex);
}

/**
 * Two pages, 400 × 300 points. Each names Jane Roe; page 1 also holds a
 * Social Security number, and a line that is not sensitive.
 */
async function statement(): Promise<Buffer> {
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const first = pdf.addPage([400, 300]);
  first.drawText('Statement for Jane Roe', { x: 30, y: 250, size: 16, font });
  first.drawText('SSN 123-45-6789', { x: 30, y: 200, size: 14, font });
  first.drawText('Balance carried forward', { x: 30, y: 60, size: 12, font });
  const second = pdf.addPage([400, 300]);
  second.drawText('Page two is public', { x: 30, y: 250, size: 16, font });
  second.drawText('Prepared by Jane Roe', { x: 30, y: 60, size: 12, font });
  pdf.setTitle('Statement for Jane Roe');
  pdf.setAuthor('Jane Roe');
  return Buffer.from(await pdf.save());
}

async function open(page: Page, name: string, buffer: Buffer) {
  await page
    .locator('[data-tool] input[type="file"]')
    .setInputFiles({ name, mimeType: 'application/pdf', buffer });
}

const stage = (page: Page) => page.locator('[data-stage]');
const shown = (page: Page, number: number) =>
  expect(page.locator(`[data-stage][data-stage-page="${number}"]`)).toBeVisible({
    timeout: 30_000,
  });
const marks = (page: Page) => page.locator('[data-stage-mark]');
/** A mark's own rectangle on the page. Its button is never under 24 px, so can be larger. */
const markOf = (page: Page, name: string) =>
  page
    .locator('[data-stage-mark]')
    .filter({ has: page.getByRole('button', { name, exact: true }) });
const summary = (page: Page) =>
  page.getByRole('region', { name: 'Document' }).locator('footer [role="status"]');

/** Brings an element to the middle of the screen, clear of the header, and gives its box. */
async function centred(target: Locator) {
  await target.evaluate((element) => element.scrollIntoView({ block: 'center' }));
  const box = await target.boundingBox();
  if (!box) throw new Error('the element has no box');
  return box;
}

/** Drags across the page between two points given as fractions of it. */
async function dragOnPage(page: Page, from: [number, number], to: [number, number]) {
  const box = await centred(stage(page));
  await page.mouse.move(box.x + from[0] * box.width, box.y + from[1] * box.height);
  await page.mouse.down();
  await page.mouse.move(box.x + to[0] * box.width, box.y + to[1] * box.height, { steps: 6 });
  await page.mouse.up();
}

/** The colour of the drawn page at a point given as fractions of it: [red, green, blue]. */
function pixelAt(page: Page, x: number, y: number): Promise<number[]> {
  return page.locator('[data-stage] canvas').evaluate(
    (element, at) => {
      const canvas = element as HTMLCanvasElement;
      const context = canvas.getContext('2d')!;
      const data = context.getImageData(
        Math.round(at.x * canvas.width),
        Math.round(at.y * canvas.height),
        1,
        1,
      ).data;
      return [data[0]!, data[1]!, data[2]!];
    },
    { x, y },
  );
}

async function applyAndSave(page: Page, name: string) {
  await page.getByRole('button', { name: 'Apply redactions and save' }).click();
  const save = page.getByRole('button', { name: new RegExp(`^Save ${name}`) });
  await expect(save).toBeVisible({ timeout: 90_000 });
  return savedFile(page, () => save.click());
}

test('a box drawn over text removes that text from the saved page for good', async ({ page }) => {
  await openTool(page, 'pdf/redact-pdf');
  const source = await statement();
  // The fixture is sound: the secret is there to be extracted before redaction, and the
  // search of the file's bytes used below does find it.
  expect((await pageTexts(source))[0]).toContain('123-45-6789');
  expect(holds(await everythingIn(source), '123-45-6789')).toBe(true);
  await open(page, 'statement.pdf', source);
  await shown(page, 1);
  await expect(summary(page)).toHaveText('No redactions yet.');
  await expect(page.getByRole('button', { name: 'Apply redactions and save' })).toBeDisabled();

  // The number sits 200 points up a 300 point page, 30 points in: drag a box across it.
  await dragOnPage(page, [0.05, 0.27], [0.5, 0.38]);
  await expect(marks(page)).toHaveCount(1);
  const box = page.getByRole('button', { name: 'Redaction 1', exact: true });
  await expect(box).toHaveAttribute('aria-pressed', 'true');
  await expect(summary(page)).toHaveText(
    '1 redaction across 1 page · redacted pages will be flattened so underlying text cannot be recovered',
  );
  // Before saving, the page under the box is untouched: the box is a preview.
  expect((await pixelAt(page, 0.02, 0.5)).every((channel) => channel > 240)).toBe(true);

  const saved = await applyAndSave(page, 'statement-redacted.pdf');
  expect(saved.name).toBe('statement-redacted.pdf');
  await expect(page.getByText('Redacted: 1 box burned into 1 flattened page')).toBeVisible();
  await expect(page.getByText('1 other page kept as it was.')).toBeVisible();

  // The proof: no text can be extracted from the redacted page, and the secret is nowhere in
  // the file, in the open or inside a compressed stream. The other page keeps its text.
  const texts = await pageTexts(saved.bytes);
  expect(texts).toEqual(['', 'Page two is public Prepared by Jane Roe']);
  const all = await everythingIn(saved.bytes);
  expect(holds(all, '123-45-6789')).toBe(false);
  expect(holds(all, 'SSN')).toBe(false);
  expect(holds(all, 'Balance carried forward')).toBe(false);
  expect(holds(all, 'Statement for Jane Roe')).toBe(false);
  expect(holds(all, 'Page two is public')).toBe(true);
  // The title named the person; metadata is stripped by default.
  const pdf = await PDFDocument.load(saved.bytes, { updateMetadata: false });
  expect(pdf.getTitle()).toBeUndefined();
  expect(pdf.getAuthor()).toBeUndefined();
  expect(pdf.getPageCount()).toBe(2);
  expect(pdf.getPage(0).getSize()).toEqual({ width: 400, height: 300 });

  // And the picture itself: black where the box was, the rest of the page still readable.
  await open(page, 'statement-redacted.pdf', saved.bytes);
  await shown(page, 1);
  await expect(marks(page)).toHaveCount(0);
  await expect
    .poll(async () => (await pixelAt(page, 0.25, 0.325)).every((channel) => channel < 16))
    .toBe(true);
  expect((await pixelAt(page, 0.02, 0.5)).every((channel) => channel > 240)).toBe(true);
});

test('search marks every match, each box can be adjusted, and flattening everything leaves only pictures', async ({
  page,
}) => {
  await openTool(page, 'pdf/redact-pdf');
  await open(page, 'statement.pdf', await statement());
  await shown(page, 1);

  // An empty search says what is missing.
  await page.getByRole('button', { name: 'Mark matches' }).click();
  await expect(page.locator('[data-tool]').getByRole('alert')).toContainText(
    'Type the text to find first.',
  );

  await page.getByRole('textbox', { name: 'Text to find' }).fill('jane roe');
  await page.getByRole('button', { name: 'Mark matches' }).click();
  await expect(
    page.getByText('2 matches marked on 2 pages. Check each box before saving.'),
  ).toBeVisible();
  await expect(summary(page)).toContainText('2 redactions across 2 pages');
  await expect(marks(page)).toHaveCount(1);
  await expectAccessible(page, 'the redaction desk with matches marked');

  // The box lies over the name: the right part of the first line of a 400 × 300 page.
  const found = page.getByRole('button', { name: 'Redaction 1', exact: true });
  const paper = await centred(stage(page));
  await expect(found).toBeVisible();
  const rect = (await markOf(page, 'Redaction 1').boundingBox())!;
  const left = (rect.x - paper.x) / paper.width;
  const right = (rect.x + rect.width - paper.x) / paper.width;
  const middle = (rect.y + rect.height / 2 - paper.y) / paper.height;
  // "Statement for " is about 104 points of the line that starts 30 points in.
  expect(left).toBeGreaterThan(0.25);
  expect(left).toBeLessThan(0.36);
  expect(right).toBeGreaterThan(0.48);
  expect(right).toBeLessThan(0.58);
  expect(middle).toBeCloseTo(1 - 256 / 300, 1);

  // Marking the same search again adds nothing; Undo takes the marks back in one step.
  await page.getByRole('button', { name: 'Mark matches' }).click();
  await expect(page.getByText('2 matches found, all marked already.')).toBeVisible();
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(summary(page)).toHaveText('No redactions yet.');
  await expect(marks(page)).toHaveCount(0);

  // A preset finds the number on this page only.
  await page.getByRole('combobox', { name: 'Look for' }).selectOption('ssn');
  await page.getByText('This page', { exact: true }).click();
  await page.getByRole('button', { name: 'Mark matches' }).click();
  await expect(
    page.getByText('1 match marked on 1 page. Check each box before saving.'),
  ).toBeVisible();
  await expect(marks(page)).toHaveCount(1);

  // A box added from the keyboard takes the focus; arrows move it, Alt resizes, Delete removes.
  await page.getByRole('button', { name: 'Add a box' }).click();
  const added = page.getByRole('button', { name: 'Redaction 2', exact: true });
  await expect(added).toBeFocused();
  const addedRect = markOf(page, 'Redaction 2');
  const before = (await addedRect.boundingBox())!;
  await page.keyboard.press('Shift+ArrowDown');
  await page.keyboard.press('Alt+Shift+ArrowRight');
  const after = (await addedRect.boundingBox())!;
  expect(after.y).toBeGreaterThan(before.y);
  expect(after.width).toBeGreaterThan(before.width);
  expect(after.height).toBeCloseTo(before.height, 0);
  await expect(page.locator('[data-stage] [role="status"]')).toContainText(/Redaction 2: \d+%/);

  // A side handle changes one side only.
  const handle = page.locator('[data-stage-handle="s"]');
  const grip = (await handle.boundingBox())!;
  await page.mouse.move(grip.x + grip.width / 2, grip.y + grip.height / 2);
  await page.mouse.down();
  await page.mouse.move(grip.x + grip.width / 2, grip.y + grip.height / 2 + 24, { steps: 4 });
  await page.mouse.up();
  const taller = (await addedRect.boundingBox())!;
  expect(taller.height).toBeCloseTo(after.height + 24, 0);
  expect(taller.y).toBeCloseTo(after.y, 0);
  expect(taller.width).toBeCloseTo(after.width, 0);

  await added.focus();
  await page.keyboard.press('Backspace');
  await expect(added).toHaveCount(0);
  await expect(marks(page)).toHaveCount(1);
  await expect(summary(page)).toContainText('1 redaction across 1 page');

  // With every page flattened, white boxes and a label, nothing but pictures is left.
  await page.getByText('White', { exact: true }).click();
  await page.getByRole('textbox', { name: 'Label in each box' }).fill('REDACTED');
  await page.getByRole('combobox', { name: 'Resolution of flattened pages' }).selectOption('150');
  await page.getByRole('switch', { name: 'Flatten all pages' }).check();
  await expect(summary(page)).toHaveText(
    '1 redaction across 1 page · every page will be flattened to a picture',
  );
  const saved = await applyAndSave(page, 'statement-redacted.pdf');
  await expect(
    page.getByText('Nothing but pictures of the pages is left in the file.'),
  ).toBeVisible();
  expect(await pageTexts(saved.bytes)).toEqual(['', '']);
  const all = await everythingIn(saved.bytes);
  for (const word of ['Jane', 'Roe', '123-45-6789', 'public', 'Balance']) {
    expect(holds(all, word), word).toBe(false);
  }
  const pdf = await PDFDocument.load(saved.bytes, { updateMetadata: false });
  expect(pdf.getPageCount()).toBe(2);
  // 400 points at 150 DPI is 833 pixels: the resolution chosen is the one used.
  const images = pdf.context
    .enumerateIndirectObjects()
    .map(([, object]) => object)
    .filter(
      (object): object is PDFRawStream =>
        object instanceof PDFRawStream &&
        object.dict.get(PDFName.of('Subtype')) === PDFName.of('Image'),
    );
  expect(images.map((image) => image.dict.lookup(PDFName.of('Width'))?.toString())).toEqual([
    '833',
    '833',
  ]);
});

test('a protected PDF opens with its password and every page is flattened', async ({ page }) => {
  await openTool(page, 'pdf/redact-pdf');
  await open(page, 'sealed.pdf', makeProtectedPdf(2, { userPassword: 'open sesame' }));
  const prompt = page.locator('[data-pdf-password]');
  await expect(prompt).toContainText('sealed.pdf is password protected');
  await expect(prompt).toContainText('Every page of its redacted copy is then saved as a picture');
  await prompt.getByLabel('Password').fill('nope');
  await prompt.getByRole('button', { name: 'Open' }).click();
  await expect(prompt).toContainText('That password did not open the file. Try again.');
  await prompt.getByLabel('Password').fill('open sesame');
  await prompt.getByRole('button', { name: 'Open' }).click();
  await shown(page, 1);
  await expect(
    page.getByText('This PDF is protected, so every page of the redacted copy'),
  ).toBeVisible();
  await expect(summary(page)).toHaveText(
    'No redactions yet · every page will be flattened to a picture',
  );

  // Its pages show a large "1" and "2" as text. Cover the first.
  await dragOnPage(page, [0.05, 0.3], [0.6, 0.7]);
  await expect(marks(page)).toHaveCount(1);
  const saved = await applyAndSave(page, 'sealed-redacted.pdf');
  const pdf = await PDFDocument.load(saved.bytes);
  expect(pdf.isEncrypted).toBe(false);
  expect(pdf.getPageCount()).toBe(2);
  expect(await pageTexts(saved.bytes)).toEqual(['', '']);
});
