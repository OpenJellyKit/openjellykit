import { openPdf, parsePageRanges, pdfFileName, savePdf } from '@/engines/pdf-pages';
import { ToolError } from '@/lib/errors';
import { MAX_BLANKS_EACH, MAX_INTERVAL, type Options } from './options';
import { s } from './strings';

/** The longest document this tool will write. */
export const MAX_OUTPUT_PAGES = 10_000;

/**
 * Where the blank pages go: `slots[i]` is how many blank pages come before
 * original page i (zero-based), and `slots[pageCount]` how many come after the
 * last page. Its length is always pageCount + 1.
 */
export type BlankPlan = { slots: number[]; added: number; total: number };

function wholeIn(value: number, max: number): boolean {
  return Number.isInteger(value) && value >= 1 && value <= max;
}

export function planBlankPages(options: Options, pageCount: number): BlankPlan {
  const slots = new Array<number>(pageCount + 1).fill(0);
  if (options.mode === 'pad') {
    const multiple = Number(options.padTo);
    const remainder = pageCount % multiple;
    if (remainder === 0) throw new ToolError(s.nothingToAdd(pageCount, multiple));
    slots[pageCount] = multiple - remainder;
  } else {
    const count = options.count;
    if (!wholeIn(count, MAX_BLANKS_EACH)) throw new ToolError(s.countRange(MAX_BLANKS_EACH));
    if (options.mode === 'every') {
      const interval = options.interval;
      if (!wholeIn(interval, MAX_INTERVAL)) throw new ToolError(s.intervalRange(MAX_INTERVAL));
      if (interval > pageCount) throw new ToolError(s.intervalTooLong(pageCount, interval));
      for (let page = interval; page <= pageCount; page += interval) slots[page] = count;
    } else {
      const chosen = new Set(
        parsePageRanges(options.pages, pageCount, {
          allowDuplicates: true,
          allowDescending: true,
        }),
      );
      // After page i is the same place as before page i + 1.
      const shift = options.mode === 'after' ? 1 : 0;
      for (const index of chosen) slots[index + shift] = count;
    }
  }
  const added = slots.reduce((sum, value) => sum + value, 0);
  const total = pageCount + added;
  if (total > MAX_OUTPUT_PAGES) {
    throw new ToolError(s.tooLong(total, MAX_OUTPUT_PAGES), { detail: s.tooLongDetail });
  }
  return { slots, added, total };
}

/**
 * The page a blank page in slot i takes its size and orientation from: the
 * page before it, or for blanks at the very start, the first page.
 */
export function neighbourOf(slot: number): number {
  return Math.max(0, slot - 1);
}

export async function countPages(data: Uint8Array | ArrayBuffer): Promise<number> {
  return (await openPdf(data)).getPageCount();
}

/**
 * Writes the PDF with the blank pages in place. Every original page and
 * everything else in the file (outline, forms, links) is kept as it was.
 */
export async function insertBlankPages(
  data: Uint8Array | ArrayBuffer,
  fileName: string,
  options: Options,
  hooks: { signal?: AbortSignal } = {},
): Promise<{ name: string; data: Uint8Array<ArrayBuffer>; pages: number; added: number }> {
  const document = await openPdf(data, { name: fileName });
  hooks.signal?.throwIfAborted();
  const pages = document.getPages();
  const plan = planBlankPages(options, pages.length);
  const { degrees } = await import('pdf-lib');
  // Last slot first, so the indices of the slots still to fill do not move.
  for (let slot = plan.slots.length - 1; slot >= 0; slot -= 1) {
    const blanks = plan.slots[slot] ?? 0;
    if (blanks === 0) continue;
    hooks.signal?.throwIfAborted();
    const like = pages[neighbourOf(slot)];
    if (!like) continue;
    // The crop box is what a reader shows, so a blank page matches what people see.
    const { width, height } = like.getCropBox();
    const rotation = like.getRotation().angle;
    for (let copy = 0; copy < blanks; copy += 1) {
      const blank = document.insertPage(slot, [width, height]);
      if (rotation % 360 !== 0) blank.setRotation(degrees(rotation));
    }
  }
  hooks.signal?.throwIfAborted();
  return {
    name: pdfFileName(fileName, s.suffix),
    data: await savePdf(document),
    pages: plan.total,
    added: plan.added,
  };
}
