import type { Page } from '@playwright/test';
import { PDFDocument, rgb, StandardFonts } from 'pdf-lib';
import { makeProtectedPdf } from '@e2e/page-grid';
import {
  activate,
  expect,
  expectAccessible,
  expectNoSidewaysScroll,
  openTool,
  pngSize,
  savedFile,
  test,
  watchPage,
} from '@e2e/support';

type Rgb = [number, number, number];
type SamplePage = { lines: string[]; box?: Rgb; size?: [number, number] };

/** A PDF of US Letter pages (unless a page says otherwise), each with a heading and lines of text. */
async function pdfWith(pages: SamplePage[]): Promise<Buffer> {
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  for (const { lines, box, size } of pages) {
    const page = pdf.addPage(size ?? [612, 792]);
    page.drawText('Master Services Agreement', { x: 72, y: 700, size: 20, font: bold });
    lines.forEach((line, row) => {
      page.drawText(line, { x: 72, y: 650 - row * 24, size: 12, font });
    });
    if (box) page.drawRectangle({ x: 72, y: 200, width: 200, height: 90, color: rgb(...box) });
  }
  return Buffer.from(await pdf.save());
}

/*
 * Two versions of a three-page agreement. Page 1 differs in its words (one line changed, one
 * added). Page 2 is identical. Page 3 has the same words, one of them in other capitals, and a
 * box whose colour changed: different to the eye, and in text only until case is ignored.
 */
const ORIGINAL: SamplePage[] = [
  { lines: ['1. Scope', 'The first release is due within 90 days.', 'Changes are in writing.'] },
  { lines: ['2. Confidentiality', 'Each party keeps the information confidential.'] },
  { lines: ['3. Fees', 'TOTAL DUE on signature.'], box: [0.1, 0.4, 0.8] },
];
const REVISED: SamplePage[] = [
  {
    lines: [
      '1. Scope',
      'The first release is due within 120 days.',
      'Changes are in writing.',
      'Hosting is included for twelve months.',
    ],
  },
  { lines: ['2. Confidentiality', 'Each party keeps the information confidential.'] },
  { lines: ['3. Fees', 'Total due on signature.'], box: [0.8, 0.3, 0.1] },
];

const pdfFile = (name: string, buffer: Buffer) => ({ name, mimeType: 'application/pdf', buffer });

/** Gives both PDFs to the first drop area at once: the first is the original. */
async function loadPair(page: Page, original: Buffer, revised: Buffer) {
  await page
    .locator('[data-dropzone] input[type="file"]')
    .first()
    .setInputFiles([pdfFile('agreement-v1.pdf', original), pdfFile('agreement-v2.pdf', revised)]);
}

const pageButton = (page: Page, name: string | RegExp) =>
  page.getByRole('list', { name: 'Pages' }).getByRole('button', { name });

const choose = (page: Page, group: string, option: string) =>
  activate(
    page.getByRole('group', { name: group, exact: true }).getByText(option, { exact: true }),
  );

/** How many pixels of a canvas are the difference map's magenta. */
async function magentaPixels(page: Page, name: RegExp): Promise<number> {
  return page.getByRole('img', { name }).evaluate((element) => {
    const canvas = element as HTMLCanvasElement;
    const { data } = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height);
    let count = 0;
    for (let i = 0; i < data.length; i += 4) {
      if (data[i] === 236 && data[i + 1] === 0 && data[i + 2] === 140) count += 1;
    }
    return count;
  });
}

test('compares two PDFs by pixel: summary, three views, page moves and the diff image', async ({
  page,
}) => {
  const watch = watchPage(page);
  await openTool(page, 'pdf/compare-pdfs');
  await expect(page.getByText('Add two PDFs to compare')).toBeVisible();
  await loadPair(page, await pdfWith(ORIGINAL), await pdfWith(REVISED));

  // Both files are named with their page counts, and the verdict arrives.
  await expect(page.getByText('agreement-v1.pdf')).toBeVisible();
  await expect(page.getByText(/^3 pages · /)).toHaveCount(2);
  const summary = page.getByRole('region', { name: 'Summary' });
  await expect(summary.getByRole('status')).toHaveText('2 of 3 pages differ.', {
    timeout: 60_000,
  });
  await expect(summary.getByText('A: 3 pages · B: 3 pages')).toBeVisible();
  await expect(summary.getByText('+1 added / −0 removed / ~2 changed')).toBeVisible();
  const stats = summary.locator('dl > div');
  await expect(stats.filter({ hasText: 'Looks different' })).toContainText('2 pages');
  await expect(stats.filter({ hasText: 'Text differs' })).toContainText('2 pages');

  // The page strip says which pages differ, and how.
  await expect(pageButton(page, 'Page 1: text differs')).toHaveCount(0);
  await expect(pageButton(page, 'Page 1: looks different and text differs')).toHaveAttribute(
    'aria-current',
    'page',
  );
  await expect(pageButton(page, 'Page 2: no differences')).toBeVisible();
  await expect(pageButton(page, 'Page 3: looks different and text differs')).toBeVisible();

  // Highlight: changed pixels in magenta, counted in words.
  const map1 = /Difference map of page 1: [\d,]+ changed pixels in magenta/;
  await expect(page.getByRole('img', { name: map1 })).toBeVisible();
  await expect(page.locator('[data-pixel-share]')).toHaveText(/^[\d.]+% of pixels changed$/);
  expect(await magentaPixels(page, map1)).toBeGreaterThan(200);
  await expectAccessible(page, 'the visual diff');
  await expectNoSidewaysScroll(page, 'the visual diff');

  // Side by side: both pages, each named.
  await choose(page, 'View', 'Side by side');
  await expect(
    page.getByRole('img', { name: 'Page 1 of the original PDF, agreement-v1.pdf' }),
  ).toBeVisible();
  await expect(
    page.getByRole('img', { name: 'Page 1 of the revised PDF, agreement-v2.pdf' }),
  ).toBeVisible();
  await expect(page.getByText('A · agreement-v1.pdf · 612 × 792 pt')).toBeVisible();

  // Split: the divider answers the keyboard and a drag.
  await choose(page, 'View', 'Split');
  const divider = page.getByRole('slider', { name: 'Split position' });
  await expect(divider).toHaveAttribute('aria-valuenow', '50');
  await divider.focus();
  await page.keyboard.press('ArrowRight');
  await expect(divider).toHaveAttribute('aria-valuenow', '51');
  await page.keyboard.press('Shift+ArrowLeft');
  await expect(divider).toHaveAttribute('aria-valuenow', '41');
  await expect(divider).toHaveAttribute(
    'aria-valuetext',
    'Original on the left 41%, revised on the right',
  );
  await page.keyboard.press('End');
  await expect(divider).toHaveAttribute('aria-valuenow', '100');
  const frame = page.locator('[data-split]');
  await frame.scrollIntoViewIfNeeded();
  const box = (await frame.boundingBox())!;
  // The middle of whatever part of the page is on screen: the drag stays on it.
  const screen = page.viewportSize()!.height;
  const y = (Math.max(box.y, 0) + Math.min(box.y + box.height, screen)) / 2;
  await page.mouse.move(box.x + box.width * 0.5, y);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.25, y, { steps: 4 });
  await page.mouse.up();
  await expect(divider).toHaveAttribute('aria-valuenow', '25');
  await expectNoSidewaysScroll(page, 'the split view');

  // Moving between pages: to the next changed one, back one, and with the filter on.
  await choose(page, 'View', 'Highlight');
  await activate(page.getByRole('button', { name: 'Next changed page' }));
  await expect(page.locator('[data-page-indicator]')).toHaveText('Page 3 of 3');
  await expect(page.getByRole('region', { name: 'Visual diff: page 3' })).toBeVisible();
  const map3 = /Difference map of page 3: [\d,]+ changed pixels/;
  await expect(page.getByRole('img', { name: map3 })).toBeVisible();
  // The box that changed colour is 400 × 180 pixels at 144 DPI.
  expect(await magentaPixels(page, map3)).toBeGreaterThan(400 * 180 - 1);

  const saved = await savedFile(page, () =>
    activate(page.getByRole('button', { name: 'Download page diff (PNG)' })),
  );
  expect(saved.name).toBe('agreement-v1-vs-agreement-v2-page-3-diff.png');
  expect(pngSize(saved.bytes)).toEqual({ width: 1224, height: 1584 });

  await activate(page.getByRole('button', { name: 'Previous page' }));
  await expect(page.locator('[data-page-indicator]')).toHaveText('Page 2 of 3');
  await expect(page.locator('[data-pixel-share]')).toHaveText('No pixels changed');
  expect(await magentaPixels(page, /Difference map of page 2: 0 changed pixels/)).toBe(0);

  await activate(page.getByRole('switch', { name: 'Changed pages only' }));
  await expect(pageButton(page, /^Page \d/)).toHaveCount(2);
  // Page 2 does not differ, so the filter moves on to the first page that does.
  await expect(page.locator('[data-page-indicator]')).toHaveText('Page 1 of 3');
  await activate(page.getByRole('button', { name: 'Next page' }));
  await expect(page.locator('[data-page-indicator]')).toHaveText('Page 3 of 3');
  watch.assertClean();
});

test('compares the text: inline and side by side, one page or all, and saves a report', async ({
  page,
}) => {
  const watch = watchPage(page);
  await openTool(page, 'pdf/compare-pdfs');
  await loadPair(page, await pdfWith(ORIGINAL), await pdfWith(REVISED));
  const summary = page.getByRole('region', { name: 'Summary' });
  await expect(summary.getByRole('status')).toHaveText('2 of 3 pages differ.', {
    timeout: 60_000,
  });

  await choose(page, 'Compare', 'Text diff');
  const pane = page.getByRole('region', { name: 'Text diff: page 1' });
  await expect(pane.getByText('1 line added, 0 removed, 1 changed.')).toBeVisible();
  const rows = page.locator('[data-diff-rows]');
  await expect(rows.locator('[data-line="remove"]')).toHaveText(
    /The first release is due within 90 days\./,
  );
  await expect(rows.locator('[data-line="add"]').first()).toContainText('within 120 days.');
  // Inside a changed line, only the characters that differ are marked.
  await expect(rows.locator('del').first()).toHaveText('9');
  await expect(rows.locator('ins').first()).toHaveText('12');
  await expect(rows.locator('[data-line="add"]').last()).toContainText(
    'Hosting is included for twelve months.',
  );

  // Side by side holds an unchanged line on both sides; inline shows it once.
  await expect(rows.locator('[data-line="same"]')).toHaveCount(6);
  await choose(page, 'Layout', 'Inline');
  await expect(rows.locator('[data-line="same"]')).toHaveCount(3);
  await expectNoSidewaysScroll(page, 'the inline text diff');
  await choose(page, 'Layout', 'Side by side');
  await expectNoSidewaysScroll(page, 'the side-by-side text diff');
  await expectAccessible(page, 'the text diff');

  // All pages: one comparison with a divider at every page.
  await choose(page, 'Scope', 'All pages');
  await expect(page.getByRole('region', { name: 'Text diff: all pages' })).toBeVisible();
  await expect(rows.locator('[data-page-divider]')).toHaveText(['Page 1', 'Page 2', 'Page 3']);
  await expect(page.getByText('1 line added, 0 removed, 2 changed.')).toBeVisible();

  // Changes only folds the unchanged lines away, the unchanged page with them.
  await activate(page.getByRole('switch', { name: 'Changes only' }));
  await expect(rows.locator('[data-page-divider]')).toHaveText(['Page 1', 'Page 3']);
  await expect(rows.getByText('Each party keeps the information confidential.')).toHaveCount(0);

  // Ignoring case, page 3 says the same thing; the summary and the page strip follow.
  await activate(page.getByRole('switch', { name: 'Ignore case' }));
  await expect(page.getByText('1 line added, 0 removed, 1 changed.')).toBeVisible();
  await expect(rows.locator('[data-page-divider]')).toHaveText(['Page 1']);
  await expect(summary.getByText('+1 added / −0 removed / ~1 changed')).toBeVisible();
  await expect(pageButton(page, 'Page 3: looks different')).toBeVisible();
  await activate(page.getByRole('switch', { name: 'Ignore whitespace' }));
  await expect(page.getByText('1 line added, 0 removed, 1 changed.')).toBeVisible();

  // The report: Markdown and plain text, named after both files.
  const markdown = await savedFile(page, () =>
    activate(page.getByRole('button', { name: 'Download diff (.md)' })),
  );
  expect(markdown.name).toBe('agreement-v1-vs-agreement-v2-comparison.md');
  const report = markdown.bytes.toString('utf8');
  expect(report).toContain('# PDF comparison');
  expect(report).toContain('- Original (A): agreement-v1.pdf (3 pages)');
  expect(report).toContain('- Pages that differ: 2 of 3');
  expect(report).toContain('- Ignoring: case, whitespace');
  expect(report).toContain('| 2 | same | same |');
  expect(report).toContain(
    '- The first release is due within 90 days.\n+ The first release is due within 120 days.',
  );
  expect(report).toContain('+ Hosting is included for twelve months.');
  const plain = await savedFile(page, () =>
    activate(page.getByRole('button', { name: 'Download diff (.txt)' })),
  );
  expect(plain.name).toBe('agreement-v1-vs-agreement-v2-comparison.txt');
  expect(plain.bytes.toString('utf8')).toContain('--- Page 1 ---');
  await expect(page.getByRole('button', { name: 'Copy report' })).toBeEnabled();
  watch.assertClean();
});

test('takes the files one at a time, states extra pages and other page sizes, and swaps', async ({
  page,
}) => {
  const watch = watchPage(page);
  await openTool(page, 'pdf/compare-pdfs');
  const shorter = await pdfWith([{ lines: ['Only page'] }]);
  const longer = await pdfWith([
    { lines: ['Only page'], size: [595, 842] },
    { lines: ['An added page'] },
  ]);

  const drops = page.locator('[data-dropzone] input[type="file"]');
  await drops.first().setInputFiles(pdfFile('short.pdf', shorter));
  await expect(page.getByText('Add the revised PDF (B) to start comparing.')).toBeVisible();
  // One place is taken, so the drop area left is the revised PDF's.
  await expect(drops).toHaveCount(1);
  await drops.first().setInputFiles(pdfFile('long.pdf', longer));

  const summary = page.getByRole('region', { name: 'Summary' });
  await expect(summary.getByRole('status')).toHaveText('2 of 2 pages differ.', {
    timeout: 60_000,
  });
  await expect(summary.getByText('A: 1 page · B: 2 pages')).toBeVisible();
  await expect(summary.getByText('1 extra page in B')).toBeVisible();

  // Page 1: the same words on paper of another size.
  await expect(
    page.getByText('Page sizes differ: A is 612 × 792 pt, B is 595 × 842 pt'),
  ).toBeVisible();
  await choose(page, 'View', 'Side by side');
  await expect(page.getByText('B · long.pdf · 595 × 842 pt')).toBeVisible();

  // Page 2 is in the revised PDF only, and says so in every view.
  await activate(pageButton(page, 'Page 2: only in the revised PDF (B)'));
  await expect(
    page.getByText('Page 2 is only in the revised PDF (B). The original PDF has 1 page.'),
  ).toBeVisible();
  await expect(
    page.getByRole('img', { name: 'Page 2 of the revised PDF, long.pdf' }),
  ).toBeVisible();
  await choose(page, 'Compare', 'Text diff');
  await expect(page.getByText('2 lines added, 0 removed, 0 changed.')).toBeVisible();
  await expectNoSidewaysScroll(page, 'an extra page');

  // Swapped, the extra page is the original's, and what was added is now removed.
  await activate(page.getByRole('button', { name: 'Swap A ↔ B' }));
  await expect(summary.getByText('A: 2 pages · B: 1 page')).toBeVisible({ timeout: 60_000 });
  await expect(summary.getByText('1 extra page in A')).toBeVisible();
  await expect(pageButton(page, 'Page 2: only in the original PDF (A)')).toBeVisible();

  // Removing one brings its drop area back; clearing both starts again.
  await activate(page.getByRole('button', { name: 'Remove the revised PDF' }));
  await expect(page.getByText('Add the revised PDF (B) to start comparing.')).toBeVisible();
  await activate(page.getByRole('button', { name: 'Clear both' }));
  await expect(page.getByText('Add two PDFs to compare')).toBeVisible();
  await expect(drops).toHaveCount(2);
  watch.assertClean();
});

test('says so when two PDFs match on every page', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'pdf/compare-pdfs');
  await loadPair(page, await pdfWith(ORIGINAL), await pdfWith(ORIGINAL));
  await expect(page.getByRole('region', { name: 'Summary' }).getByRole('status')).toHaveText(
    'All 3 pages match: the same pixels at this sensitivity and the same text.',
    { timeout: 60_000 },
  );
  await expect(page.getByRole('button', { name: 'Next changed page' })).toBeDisabled();
  await expect(page.locator('[data-pixel-share]')).toHaveText('No pixels changed');
  await activate(page.getByRole('switch', { name: 'Changed pages only' }));
  await expect(page.getByText('No page differs, so there is nothing to show')).toBeVisible();
  await choose(page, 'Compare', 'Text diff');
  await expect(page.getByText('The text of this page is the same in both PDFs.')).toBeVisible();
  watch.assertClean();
});

test('opens a protected PDF with its password, and turns away what is not a PDF', async ({
  page,
}) => {
  await openTool(page, 'pdf/compare-pdfs');
  const drops = page.locator('[data-dropzone] input[type="file"]');
  await drops.first().setInputFiles(pdfFile('notes.pdf', Buffer.from('this is not a PDF at all')));
  await expect(page.getByText('notes.pdf could not be read as a PDF.')).toBeVisible();
  await page.getByRole('button', { name: 'Replace the original PDF' }).scrollIntoViewIfNeeded();
  await page
    .locator('input[type="file"][hidden]')
    .setInputFiles(pdfFile('sealed.pdf', makeProtectedPdf(2, { userPassword: 'open sesame' })));

  const prompt = page.locator('[data-pdf-password]');
  await expect(prompt).toContainText('sealed.pdf is password protected');
  await expect(prompt).toContainText('The password only opens the file for comparing.');
  await prompt.getByLabel('Password').fill('wrong');
  await prompt.getByRole('button', { name: 'Open' }).click();
  await expect(prompt).toContainText('That password did not open the file. Try again.');
  await prompt.getByLabel('Password').fill('open sesame');
  await prompt.getByRole('button', { name: 'Open' }).click();
  await expect(page.getByText(/^2 pages · /)).toBeVisible();

  await drops.first().setInputFiles(pdfFile('open.pdf', await pdfWith([{ lines: ['Hello'] }])));
  await expect(
    page.getByRole('region', { name: 'Summary' }).getByText('A: 2 pages · B: 1 page'),
  ).toBeVisible({ timeout: 60_000 });
});

test('the sample pair shows the tool at work', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'pdf/compare-pdfs');
  await activate(page.getByRole('button', { name: 'Try a sample pair' }));
  await expect(page.getByText('service-agreement-v1.pdf')).toBeVisible();
  await expect(page.getByRole('region', { name: 'Summary' }).getByRole('status')).toHaveText(
    '2 of 3 pages differ.',
    { timeout: 60_000 },
  );
  await expect(pageButton(page, 'Page 2: no differences')).toBeVisible();
  watch.assertClean();
});
