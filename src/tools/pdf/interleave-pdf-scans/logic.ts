import { ToolError } from '@/lib/errors';
import { assemblePages, openPdf, pdfFileName, savePdf } from '@/engines/pdf-pages';
import type { Options } from './options';
import { s } from './strings';

/** A page of the fronts file (0) or the backs file (1), zero-based. */
export type Slot = { from: 0 | 1; index: number };

/**
 * Front 1, back 1, front 2, back 2… When one file runs out, the rest of the
 * other follows in order, so a final sheet whose blank back was not scanned
 * still ends the document. With `reverseBacks`, the backs file is read from its
 * last page, as it comes out of a scanner after the stack is turned over.
 */
export function weaveOrder(fronts: number, backs: number, reverseBacks: boolean): Slot[] {
  const backAt = (position: number) => (reverseBacks ? backs - 1 - position : position);
  const order: Slot[] = [];
  for (let position = 0; position < Math.max(fronts, backs); position += 1) {
    if (position < fronts) order.push({ from: 0, index: position });
    if (position < backs) order.push({ from: 1, index: backAt(position) });
  }
  return order;
}

export type ScanFile = { name: string; data: Uint8Array | ArrayBuffer };

export async function countPages(file: ScanFile): Promise<number> {
  return (await openPdf(file.data, { name: file.name })).getPageCount();
}

/** Weaves a fronts PDF and a backs PDF into one, named after the fronts file. */
export async function interleaveScans(
  files: readonly ScanFile[],
  options: Options,
  hooks: { signal?: AbortSignal; onStep?: (name: string) => void } = {},
): Promise<{ name: string; data: Uint8Array<ArrayBuffer>; pages: number }> {
  const [fronts, backs] = files;
  if (!fronts || !backs || files.length !== 2) throw new ToolError(s.needTwo);
  const open = async (file: ScanFile) => {
    hooks.signal?.throwIfAborted();
    hooks.onStep?.(file.name);
    return openPdf(file.data, { name: file.name });
  };
  const frontDoc = await open(fronts);
  const backDoc = await open(backs);
  const order = weaveOrder(frontDoc.getPageCount(), backDoc.getPageCount(), options.reverseBacks);
  const woven = await assemblePages(
    order.map(({ from, index }) => ({ document: from === 0 ? frontDoc : backDoc, index })),
    hooks,
  );
  hooks.signal?.throwIfAborted();
  return {
    name: pdfFileName(fronts.name, s.suffix),
    data: await savePdf(woven),
    pages: order.length,
  };
}
