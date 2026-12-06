import { createHash } from 'node:crypto';
import { expect, type Locator, type Page } from '@playwright/test';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import { openTool } from './support';

/*
 * Fixtures and gestures for the tools built on the PDF page grid
 * (src/ui/pdf-pages): documents whose pages can be told apart after they are
 * written, protected documents, and the ways a person moves a page.
 */

/** Page n of a book is this much wider than `firstWidth`, so a written file gives its order away. */
const STEP = 1;

/**
 * A PDF with a large number on every page. Page n is `firstWidth + n` points
 * wide and 400 tall, so `bookOrder` can read the order of a file made from it.
 */
export async function makeBook(pageCount: number, firstWidth = 280): Promise<Buffer> {
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.HelveticaBold);
  for (let number = 1; number <= pageCount; number += 1) {
    const page = pdf.addPage([firstWidth + number * STEP, 400]);
    page.drawRectangle({
      x: 12,
      y: 12,
      width: page.getWidth() - 24,
      height: 376,
      borderColor: rgb(0.25, 0.35, 0.55),
      borderWidth: 2,
    });
    page.drawText(String(number), { x: 40, y: 160, size: 90, font, color: rgb(0.1, 0.2, 0.4) });
  }
  return Buffer.from(await pdf.save());
}

export type WrittenPage = { number: number; rotation: number; width: number; height: number };

/** The pages of a PDF written from books: which page of its book each one was, and its turn. */
export async function bookPages(data: Uint8Array, firstWidth = 280): Promise<WrittenPage[]> {
  const pdf = await PDFDocument.load(data);
  return pdf.getPages().map((page) => ({
    number: Math.round((page.getWidth() - firstWidth) / STEP),
    rotation: ((page.getRotation().angle % 360) + 360) % 360,
    width: page.getWidth(),
    height: page.getHeight(),
  }));
}

export async function bookOrder(data: Uint8Array, firstWidth = 280): Promise<number[]> {
  return (await bookPages(data, firstWidth)).map((page) => page.number);
}

/* ------------------------------------------------------------------------ */
/* A protected PDF, written by hand: no library here writes encryption.      */
/* ------------------------------------------------------------------------ */

const PADDING = Buffer.from(
  '28bf4e5e4e758a4164004e56fffa01082e2e00b6d0683e802f0ca9fe6453697a',
  'hex',
);

function rc4(key: Uint8Array, data: Uint8Array): Buffer {
  const state = Array.from({ length: 256 }, (_, index) => index);
  let j = 0;
  for (let i = 0; i < 256; i += 1) {
    j = (j + state[i]! + key[i % key.length]!) & 255;
    [state[i], state[j]] = [state[j]!, state[i]!];
  }
  const out = Buffer.alloc(data.length);
  let i = 0;
  j = 0;
  for (let at = 0; at < data.length; at += 1) {
    i = (i + 1) & 255;
    j = (j + state[i]!) & 255;
    [state[i], state[j]] = [state[j]!, state[i]!];
    out[at] = data[at]! ^ state[(state[i]! + state[j]!) & 255]!;
  }
  return out;
}

const md5 = (...parts: Uint8Array[]): Buffer => {
  const hash = createHash('md5');
  for (const part of parts) hash.update(part);
  return hash.digest();
};

const padded = (password: string): Buffer =>
  Buffer.concat([Buffer.from(password, 'latin1'), PADDING]).subarray(0, 32);

/**
 * A PDF encrypted the oldest standard way (40-bit RC4, revision 2), which
 * every reader still opens. With a `userPassword` it cannot be opened without
 * one; with only an `ownerPassword` it opens freely but is still encrypted,
 * the way files that "restrict editing" are. Page n is `280 + n` points wide.
 */
export function makeProtectedPdf(
  pageCount: number,
  passwords: { userPassword?: string; ownerPassword?: string },
): Buffer {
  const user = passwords.userPassword ?? '';
  const owner = passwords.ownerPassword ?? user;
  const id = Buffer.from('0123456789abcdef0123456789abcdef', 'hex');
  const permissions = Buffer.alloc(4);
  permissions.writeInt32LE(-44);
  const ownerEntry = rc4(md5(padded(owner)).subarray(0, 5), padded(user));
  const key = md5(padded(user), ownerEntry, permissions, id).subarray(0, 5);
  const userEntry = rc4(key, PADDING);
  const objectKey = (number: number): Buffer =>
    md5(key, Buffer.from([number & 255, (number >> 8) & 255, (number >> 16) & 255, 0, 0])).subarray(
      0,
      10,
    );

  // 1 catalog, 2 page tree, 3 font, 4 encryption, then a page and its content for each page.
  const bodies: Buffer[] = [];
  const kids: string[] = [];
  for (let page = 0; page < pageCount; page += 1) kids.push(`${5 + page * 2} 0 R`);
  bodies[1] = Buffer.from('<< /Type /Catalog /Pages 2 0 R >>');
  bodies[2] = Buffer.from(`<< /Type /Pages /Count ${pageCount} /Kids [${kids.join(' ')}] >>`);
  bodies[3] = Buffer.from('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>');
  bodies[4] = Buffer.from(
    `<< /Filter /Standard /V 1 /R 2 /Length 40 /P -44 /O <${ownerEntry.toString('hex')}> /U <${userEntry.toString('hex')}> >>`,
  );
  for (let page = 0; page < pageCount; page += 1) {
    const pageObject = 5 + page * 2;
    const contentObject = pageObject + 1;
    bodies[pageObject] = Buffer.from(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${280 + page + 1} 400] /Resources << /Font << /F1 3 0 R >> >> /Contents ${contentObject} 0 R >>`,
    );
    const content = rc4(
      objectKey(contentObject),
      Buffer.from(`BT /F1 90 Tf 40 160 Td (${page + 1}) Tj ET`),
    );
    bodies[contentObject] = Buffer.concat([
      Buffer.from(`<< /Length ${content.length} >>\nstream\n`),
      content,
      Buffer.from('\nendstream'),
    ]);
  }

  const chunks: Buffer[] = [Buffer.from('%PDF-1.4\n%\xff\xff\xff\xff\n', 'latin1')];
  const offsets: number[] = [];
  let length = chunks[0]!.length;
  for (let number = 1; number < bodies.length; number += 1) {
    offsets[number] = length;
    const object = Buffer.concat([
      Buffer.from(`${number} 0 obj\n`),
      bodies[number]!,
      Buffer.from('\nendobj\n'),
    ]);
    chunks.push(object);
    length += object.length;
  }
  const table = [`xref\n0 ${bodies.length}\n`, '0000000000 65535 f \n'];
  for (let number = 1; number < bodies.length; number += 1) {
    table.push(`${String(offsets[number]).padStart(10, '0')} 00000 n \n`);
  }
  const hexId = id.toString('hex');
  chunks.push(
    Buffer.from(
      `${table.join('')}trailer\n<< /Size ${bodies.length} /Root 1 0 R /Encrypt 4 0 R /ID [<${hexId}> <${hexId}>] >>\nstartxref\n${length}\n%%EOF\n`,
    ),
  );
  return Buffer.concat(chunks);
}

/* ------------------------------------------------------------------------ */
/* The grid                                                                  */
/* ------------------------------------------------------------------------ */

export type PdfFile = { name: string; buffer: Buffer };

const asUpload = (file: PdfFile) => ({
  name: file.name,
  mimeType: 'application/pdf',
  buffer: file.buffer,
});

/** Gives files to the tool's file input: the first one on the page, which every state has. */
export async function addPdfs(page: Page, ...files: PdfFile[]): Promise<void> {
  await page.locator('input[type="file"]').first().setInputFiles(files.map(asUpload));
}

/** Opens a tool built on the page grid and gives it files; waits until `pages` pages are laid out. */
export async function openWithPdfs(
  page: Page,
  tool: string,
  files: PdfFile[],
  pages: number,
): Promise<void> {
  await openTool(page, tool);
  await addPdfs(page, ...files);
  await expect(cells(page)).toHaveCount(pages, { timeout: 30_000 });
}

/** The pages of the grid, in the order shown. */
export const cells = (page: Page): Locator => page.getByRole('listbox').getByRole('option');

/** The lines under the pages: "1", "2 · was 5", "Deleted · was 3"… */
export async function captions(page: Page): Promise<string[]> {
  return page
    .locator('[data-page-id] > span:last-child')
    .evaluateAll((spans) => spans.map((span) => span.textContent ?? ''));
}

/** The original page number of each page shown, deleted ones included, read from its caption. */
export async function shownOrder(page: Page): Promise<number[]> {
  return (await captions(page)).map((caption) => {
    if (caption.endsWith('blank')) return Number.NaN;
    const was = /(?:was |[A-Z]+)(\d+)$/.exec(caption);
    return Number(was ? was[1] : (/^(\d+)/.exec(caption)?.[1] ?? Number.NaN));
  });
}

/** What the grid last said to screen readers. */
export const announced = (page: Page): Locator => page.locator('[data-page-announcer]');

/** Where a pointer has to be to drop before the page at `index`, or after it. */
async function dropPoint(
  page: Page,
  index: number,
  side: 'before' | 'after',
  bring = true,
): Promise<{ x: number; y: number }> {
  const target = cells(page).nth(index);
  // Mid-screen, clear of the edges where a drag scrolls the page.
  if (bring) await target.evaluate((cell) => cell.scrollIntoView({ block: 'center' }));
  const box = await target.boundingBox();
  if (!box) throw new Error(`page ${index} is not on screen`);
  return {
    x: side === 'before' ? box.x + box.width * 0.2 : box.x + box.width * 0.8,
    y: box.y + box.height / 2,
  };
}

/** The middle of the page at `index`, brought mid-screen first unless told not to. */
export async function centre(
  page: Page,
  index: number,
  bring = true,
): Promise<{ x: number; y: number }> {
  const source = cells(page).nth(index);
  if (bring) await source.evaluate((cell) => cell.scrollIntoView({ block: 'center' }));
  const box = await source.boundingBox();
  if (!box) throw new Error(`page ${index} is not on screen`);
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

/** Drags the page at `from` with the mouse and drops it before (or after) the page at `to`. */
export async function dragWithMouse(
  page: Page,
  from: number,
  to: number,
  side: 'before' | 'after' = 'before',
): Promise<void> {
  const start = await centre(page, from);
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move(start.x + 12, start.y + 4, { steps: 3 });
  const end = await dropPoint(page, to, side);
  await page.mouse.move(end.x, end.y, { steps: 12 });
  await expect(page.locator('[data-drop-marker]')).toBeVisible();
  await page.mouse.up();
}

type TouchStep = { type: 'pointerdown' | 'pointermove' | 'pointerup'; x: number; y: number };

/**
 * Sends the pointer events of one finger to the page at `index`. Synthetic,
 * so they run in every engine; what they cannot show is the browser's own
 * scrolling, which the Chromium phone project tests with real touches.
 */
async function finger(page: Page, index: number, steps: TouchStep[], pauseMs = 0): Promise<void> {
  const target = cells(page).nth(index);
  for (const [at, step] of steps.entries()) {
    await target.evaluate((cell, event) => {
      const receiver = event.type === 'pointerdown' ? cell : window;
      receiver.dispatchEvent(
        new PointerEvent(event.type, {
          bubbles: true,
          cancelable: true,
          composed: true,
          pointerId: 7,
          pointerType: 'touch',
          isPrimary: true,
          button: 0,
          buttons: event.type === 'pointerup' ? 0 : 1,
          clientX: event.x,
          clientY: event.y,
        }),
      );
    }, step);
    if (at === 0 && pauseMs > 0) await page.waitForTimeout(pauseMs);
  }
}

/** Rests a finger on the page at `from` until it lifts, then drags it before (or after) `to`. */
export async function dragWithFinger(
  page: Page,
  from: number,
  to: number,
  side: 'before' | 'after' = 'before',
): Promise<void> {
  // The page to land by is brought mid-screen first, so the press is where the page then is.
  await dropPoint(page, to, side);
  const start = await centre(page, from, false);
  const end = await dropPoint(page, to, side, false);
  const steps: TouchStep[] = [{ type: 'pointerdown', ...start }];
  for (let step = 1; step <= 8; step += 1) {
    steps.push({
      type: 'pointermove',
      x: start.x + ((end.x - start.x) * step) / 8,
      y: start.y + ((end.y - start.y) * step) / 8,
    });
  }
  steps.push({ type: 'pointerup', ...end });
  await finger(page, from, steps, 500);
  // A real finger is followed by nothing; the grid waits a moment for the click a mouse sends.
  await page.waitForTimeout(150);
}

/** A quick flick across the page at `index`: what a finger does when it scrolls. */
export async function flick(page: Page, index: number): Promise<void> {
  const start = await centre(page, index);
  await finger(page, index, [
    { type: 'pointerdown', ...start },
    { type: 'pointermove', x: start.x, y: start.y - 40 },
    { type: 'pointermove', x: start.x, y: start.y - 120 },
    { type: 'pointerup', x: start.x, y: start.y - 120 },
  ]);
  // Past the time a resting finger would have lifted the page.
  await page.waitForTimeout(500);
}

/** Presses a key with Control held. The grid takes Control and Command alike. */
export async function command(page: Page, key: string): Promise<void> {
  await page.keyboard.press(`Control+${key}`);
}

/** Makes the result and returns the button that downloads it. */
export async function make(page: Page, label: string | RegExp, file: string): Promise<Locator> {
  await page.getByRole('button', { name: label }).click();
  const download = page.getByRole('button', { name: `Download ${file}` });
  await expect(download).toBeVisible({ timeout: 30_000 });
  return download;
}
