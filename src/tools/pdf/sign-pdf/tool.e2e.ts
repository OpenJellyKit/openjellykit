import { createRequire } from 'node:module';
import path from 'node:path';
import { crc32, deflateSync } from 'node:zlib';
import type { Locator, Page } from '@playwright/test';
import {
  decodePDFRawStream,
  PDFArray,
  PDFDocument,
  PDFName,
  PDFRawStream,
  StandardFonts,
} from 'pdf-lib';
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

/** How many pictures each page of a PDF draws, by the image objects its resources hold. */
async function picturesPerPage(bytes: Uint8Array): Promise<number[]> {
  const pdf = await PDFDocument.load(bytes);
  return pdf.getPages().map((page) => {
    const objects = page.node.Resources()?.lookup(PDFName.of('XObject'));
    if (!objects || !('entries' in objects)) return 0;
    const entries = (objects as { entries(): [PDFName, unknown][] }).entries();
    return entries.filter(([, ref]) => {
      const target = pdf.context.lookup(ref as never);
      return (
        target instanceof PDFRawStream &&
        target.dict.get(PDFName.of('Subtype')) === PDFName.of('Image')
      );
    }).length;
  });
}

async function agreement(pageCount: number): Promise<Buffer> {
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  for (let number = 1; number <= pageCount; number += 1) {
    const page = pdf.addPage([400, 300]);
    page.drawText(`Agreement page ${number}`, { x: 30, y: 250, size: 20, font });
    page.drawText('Signed: ______________', { x: 30, y: 60, size: 12, font });
  }
  return Buffer.from(await pdf.save());
}

/** A scan of a signature: off-white paper with a dark blue stroke across it. */
function scannedSignature(): Buffer {
  const width = 120;
  const height = 48;
  const raw = Buffer.alloc((width * 3 + 1) * height);
  for (let y = 0; y < height; y += 1) {
    const row = y * (width * 3 + 1);
    for (let x = 0; x < width; x += 1) {
      const ink = x >= 20 && x < 100 && y >= 20 && y < 28;
      raw.set(ink ? [22, 30, 96] : [247, 245, 240], row + 1 + x * 3);
    }
  }
  const chunk = (type: string, data: Buffer) => {
    const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
    const out = Buffer.alloc(body.length + 8);
    out.writeUInt32BE(data.length, 0);
    body.copy(out, 4);
    out.writeUInt32BE(crc32(body), body.length + 4);
    return out;
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8;
  header[9] = 2;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

async function open(page: Page, name: string, buffer: Buffer) {
  await page
    .locator('[data-tool] input[type="file"]:not([data-signature-image])')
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

/** Brings an element to the middle of the screen, clear of the header, and gives its box. */
async function centred(target: Locator) {
  await target.evaluate((element) => element.scrollIntoView({ block: 'center' }));
  const box = await target.boundingBox();
  if (!box) throw new Error('the element has no box');
  return box;
}

async function drawSignature(page: Page) {
  const pad = page.locator('[data-signature-pad]');
  const box = await centred(pad);
  const at = (x: number, y: number) => [box.x + x * box.width, box.y + y * box.height] as const;
  await page.mouse.move(...at(0.15, 0.6));
  await page.mouse.down();
  for (let step = 1; step <= 24; step += 1) {
    await page.mouse.move(...at(0.15 + step * 0.025, 0.55 + 0.2 * Math.sin(step / 3)), {
      steps: 2,
    });
  }
  await page.mouse.up();
  await expect(page.getByRole('img', { name: 'Signature pad with 1 stroke.' })).toBeVisible();
}

async function saveSigned(page: Page, name: string) {
  await page.getByRole('button', { name: 'Save signed PDF' }).click();
  const save = page.getByRole('button', { name: new RegExp(`^Save ${name}`) });
  await expect(save).toBeVisible({ timeout: 60_000 });
  return savedFile(page, () => save.click());
}

test('a drawn signature is placed on two pages and the copy keeps its text', async ({ page }) => {
  await openTool(page, 'pdf/sign-pdf');
  await open(page, 'lease.pdf', await agreement(3));
  await shown(page, 1);
  await expect(page.getByText('No signature placed yet.')).toBeVisible();
  // Nothing is drawn yet: asking to place says what is missing, and places nothing.
  await page.getByRole('button', { name: 'Add signature to page' }).click();
  await expect(page.locator('[data-tool]').getByRole('alert')).toContainText(
    'Draw your signature on the pad first.',
  );
  await expect(marks(page)).toHaveCount(0);

  await drawSignature(page);
  await page.getByRole('button', { name: 'Add signature to page' }).click();
  await expect(page.getByRole('button', { name: 'Signature 1', exact: true })).toBeVisible();
  await expect(page.getByText('1 signature on 1 page.')).toBeVisible();

  // On the next page, a click on the paper places it where the click was.
  await page.getByRole('button', { name: 'Next page' }).click();
  await shown(page, 2);
  await expect(marks(page)).toHaveCount(0);
  const paper = await centred(stage(page));
  await page.mouse.click(paper.x + paper.width * 0.35, paper.y + paper.height * 0.7);
  const second = page.getByRole('button', { name: 'Signature 2', exact: true });
  await expect(second).toBeVisible();
  const placed = (await markOf(page, 'Signature 2').boundingBox())!;
  const fresh = (await stage(page).boundingBox())!;
  expect((placed.x + placed.width / 2 - fresh.x) / fresh.width).toBeCloseTo(0.35, 1);
  expect((placed.y + placed.height / 2 - fresh.y) / fresh.height).toBeCloseTo(0.7, 1);
  await expect(page.getByText('2 signatures on 2 pages.')).toBeVisible();

  // Going back shows the first page's signature again: each page keeps its own.
  await page.getByRole('button', { name: 'Previous page' }).click();
  await shown(page, 1);
  await expect(page.getByRole('button', { name: 'Signature 1', exact: true })).toBeVisible();
  await expect(marks(page)).toHaveCount(1);

  const saved = await saveSigned(page, 'lease-signed.pdf');
  expect(saved.name).toBe('lease-signed.pdf');
  expect(await pageTexts(saved.bytes)).toEqual([
    'Agreement page 1 Signed: ______________',
    'Agreement page 2 Signed: ______________',
    'Agreement page 3 Signed: ______________',
  ]);
  expect(await picturesPerPage(saved.bytes)).toEqual([1, 1, 0]);
  await expect(page.getByText('Signed: 2 signatures on 2 pages')).toBeVisible();
});

test('a typed signature with a date is moved, resized and removed from the keyboard', async ({
  page,
}) => {
  await openTool(page, 'pdf/sign-pdf');
  await open(page, 'form.pdf', await agreement(1));
  await shown(page, 1);
  await page.getByText('Type', { exact: true }).click();
  await page.getByRole('textbox', { name: 'Your name' }).fill('Ada Lovelace');
  await page.getByRole('button', { name: 'Handwritten' }).click();
  await expect(page.getByRole('button', { name: 'Handwritten' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await page.getByText('Navy blue', { exact: true }).click();
  await page.getByRole('switch', { name: 'Add date stamp' }).check();
  await page.getByRole('combobox', { name: 'Date format' }).selectOption('iso');
  await page.getByRole('button', { name: 'Add signature to page' }).click();

  const signature = page.getByRole('button', { name: 'Signature 1', exact: true });
  const date = page.getByRole('button', { name: 'Date 1', exact: true });
  await expect(signature).toBeVisible();
  await expect(date).toBeVisible();
  await expect(page.getByText('1 signature and 1 date on 1 page.')).toBeVisible();
  await expectAccessible(page, 'the signing desk with a signature and a date placed');

  // Arrow keys move it; Shift takes larger steps; Alt resizes, keeping its shape.
  await signature.evaluate((element) => element.scrollIntoView({ block: 'center' }));
  const rect = markOf(page, 'Signature 1');
  const before = (await rect.boundingBox())!;
  await signature.focus();
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('Shift+ArrowUp');
  const moved = (await rect.boundingBox())!;
  expect(moved.x).toBeLessThan(before.x);
  expect(moved.y).toBeLessThan(before.y);
  expect(moved.width).toBeCloseTo(before.width, 0);
  await expect(page.locator('[data-stage] [role="status"]')).toContainText(/Signature 1: \d+%/);
  await page.keyboard.press('Alt+Shift+ArrowLeft');
  const smaller = (await rect.boundingBox())!;
  expect(smaller.width).toBeLessThan(moved.width);
  expect(smaller.width / smaller.height).toBeCloseTo(moved.width / moved.height, 1);

  // Dragging a corner resizes it too, and the opposite corner stays put.
  const corner = page.locator('[data-stage-handle="se"]');
  const grip = (await corner.boundingBox())!;
  await page.mouse.move(grip.x + grip.width / 2, grip.y + grip.height / 2);
  await page.mouse.down();
  await page.mouse.move(grip.x + grip.width / 2 + 40, grip.y + grip.height / 2 + 30, { steps: 4 });
  await page.mouse.up();
  const larger = (await rect.boundingBox())!;
  expect(larger.width).toBeGreaterThan(smaller.width + 20);
  expect(larger.x).toBeCloseTo(smaller.x, 0);
  expect(larger.y).toBeCloseTo(smaller.y, 0);

  // Delete removes the selected one and leaves the other.
  await date.focus();
  await page.keyboard.press('Delete');
  await expect(date).toHaveCount(0);
  await expect(signature).toBeVisible();
  await expect(page.getByText('1 signature on 1 page.')).toBeVisible();

  const saved = await saveSigned(page, 'form-signed.pdf');
  expect(await picturesPerPage(saved.bytes)).toEqual([1]);
  expect(await pageTexts(saved.bytes)).toEqual(['Agreement page 1 Signed: ______________']);
});

test('an uploaded scan loses its paper and is drawn where it was dragged', async ({ page }) => {
  await openTool(page, 'pdf/sign-pdf');
  await open(page, 'letter.pdf', await agreement(1));
  await shown(page, 1);
  await page.getByText('Upload', { exact: true }).click();
  await page.locator('input[data-signature-image]').setInputFiles({
    name: 'my-signature.png',
    mimeType: 'image/png',
    buffer: scannedSignature(),
  });
  const preview = page.getByRole('img', { name: 'Your uploaded signature' });
  await expect(preview).toBeVisible();
  // The picture is trimmed to the ink: 80 × 8 pixels of stroke, with a 2 pixel margin.
  const read = () =>
    preview.evaluate(async (element) => {
      const image = element as HTMLImageElement;
      await image.decode();
      const canvas = document.createElement('canvas');
      canvas.width = image.naturalWidth;
      canvas.height = image.naturalHeight;
      const context = canvas.getContext('2d')!;
      context.drawImage(image, 0, 0);
      const corner = context.getImageData(0, 0, 1, 1).data;
      const middle = context.getImageData(canvas.width >> 1, canvas.height >> 1, 1, 1).data;
      return {
        width: canvas.width,
        height: canvas.height,
        cornerAlpha: corner[3],
        middleAlpha: middle[3],
        middleBlue: middle[2],
      };
    });
  const lifted = await read();
  expect(lifted).toMatchObject({ width: 84, height: 12, cornerAlpha: 0, middleAlpha: 255 });
  // The ink keeps its own dark blue.
  expect(lifted.middleBlue).toBeGreaterThan(80);
  expect(lifted.middleBlue).toBeLessThan(112);

  // With the paper kept, the whole scan is the picture.
  await page.getByRole('switch', { name: 'Remove light background' }).uncheck();
  await expect.poll(async () => (await read()).width).toBe(120);
  expect((await read()).cornerAlpha).toBe(255);
  await page.getByRole('switch', { name: 'Remove light background' }).check();
  await expect.poll(async () => (await read()).width).toBe(84);

  await page.getByRole('button', { name: 'Add signature to page' }).click();
  const signature = page.getByRole('button', { name: 'Signature 1', exact: true });
  await expect(signature).toBeVisible();

  // Drag it up and to the left, onto the line it belongs on.
  await signature.evaluate((element) => element.scrollIntoView({ block: 'center' }));
  const rect = markOf(page, 'Signature 1');
  const from = (await rect.boundingBox())!;
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(from.x + from.width / 2 - 60, from.y + from.height / 2 - 20, { steps: 5 });
  await page.mouse.up();
  const to = (await rect.boundingBox())!;
  expect(to.x).toBeCloseTo(from.x - 60, 0);
  expect(to.y).toBeCloseTo(from.y - 20, 0);

  // Where it sits on the page, as shares of it, read before saving scrolls the screen.
  const paper = (await stage(page).boundingBox())!;
  const across = (to.x - paper.x) / paper.width;
  const down = (to.y + to.height - paper.y) / paper.height;

  const saved = await saveSigned(page, 'letter-signed.pdf');
  expect(await picturesPerPage(saved.bytes)).toEqual([1]);
  // Where it was drawn in the file: the same share of the page as on screen.
  const pdf = await PDFDocument.load(saved.bytes);
  const contents = pdf.getPage(0).node.Contents();
  const parts = contents instanceof PDFArray ? contents.asArray() : [];
  const last = pdf.context.lookup(parts[parts.length - 1]) as PDFRawStream;
  const drawn = Buffer.from(decodePDFRawStream(last).decode()).toString('latin1');
  const move = /1 0 0 1 (\S+) (\S+) cm/.exec(drawn)!;
  expect(Number(move[1]) / 400).toBeCloseTo(across, 1);
  expect(1 - Number(move[2]) / 300).toBeCloseTo(down, 1);
});

test('a protected PDF opens with its password and is signed as page pictures', async ({ page }) => {
  await openTool(page, 'pdf/sign-pdf');
  await open(page, 'sealed.pdf', makeProtectedPdf(2, { userPassword: 'open sesame' }));
  const prompt = page.locator('[data-pdf-password]');
  await expect(prompt).toContainText('sealed.pdf is password protected');
  await expect(prompt).toContainText('saved as page pictures, without the password');
  await expectAccessible(page, 'the password prompt');
  await prompt.getByLabel('Password').fill('wrong');
  await prompt.getByRole('button', { name: 'Open' }).click();
  await expect(prompt).toContainText('That password did not open the file. Try again.');
  await prompt.getByLabel('Password').fill('open sesame');
  await prompt.getByRole('button', { name: 'Open' }).click();
  await shown(page, 1);
  await expect(
    page.getByText('This PDF is protected, so the signed copy is saved as'),
  ).toBeVisible();

  await page.getByText('Type', { exact: true }).click();
  await page.getByRole('textbox', { name: 'Your name' }).fill('Grace Hopper');
  await page.getByRole('button', { name: 'Add signature to page' }).click();
  await expect(page.getByRole('button', { name: 'Signature 1', exact: true })).toBeVisible();

  const saved = await saveSigned(page, 'sealed-signed.pdf');
  // The copy opens without a password, and each page is one picture with no text.
  const pdf = await PDFDocument.load(saved.bytes);
  expect(pdf.isEncrypted).toBe(false);
  expect(pdf.getPageCount()).toBe(2);
  expect(pdf.getPage(0).getWidth()).toBeCloseTo(281, 0);
  expect(await picturesPerPage(saved.bytes)).toEqual([1, 1]);
  expect(await pageTexts(saved.bytes)).toEqual(['', '']);
  await expect(page.getByText('Saved as page pictures at 200 DPI.')).toBeVisible();

  // A file that only restricts editing opens without asking, and says the same.
  await open(page, 'restricted.pdf', makeProtectedPdf(1, { ownerPassword: 'owner' }));
  await shown(page, 1);
  await expect(prompt).toHaveCount(0);
  await expect(
    page.getByText('This PDF is protected, so the signed copy is saved as'),
  ).toBeVisible();
  await expect(page.getByText('No signature placed yet.')).toBeVisible();
});
