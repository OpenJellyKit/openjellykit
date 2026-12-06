import { copyPages, openPdf, pdfFileName, savePdf } from '@/engines/pdf-pages';
import { ToolError } from '@/lib/errors';
import type { Options } from './options';
import { s } from './strings';

const KB = 1024;
const MB = 1024 * 1024;
export const MIN_TARGET = 20 * KB;
export const MAX_TARGET = 2000 * MB;

/** The size typed, in bytes. A megabyte is 1,048,576 bytes, as sizes are shown on this site. */
export function targetBytes(options: Options): number {
  const bytes = Math.floor(options.size * (options.unit === 'kb' ? KB : MB));
  if (!(bytes >= MIN_TARGET && bytes <= MAX_TARGET)) throw new ToolError(s.sizeRange);
  return bytes;
}

/** One part: pages `first` to `last` (zero-based, inclusive) and the saved file. */
export type Part = {
  first: number;
  last: number;
  data: Uint8Array<ArrayBuffer>;
  oversize: boolean;
};

/** Saves pages `first` to `last` as a PDF of their own. */
export type Probe = (first: number, last: number) => Promise<Uint8Array<ArrayBuffer>>;

export type Hooks = { signal?: AbortSignal; onProgress?: (done: number, total: number) => void };

/**
 * Cuts `pageCount` pages into runs that each save to at most `target` bytes,
 * as long as possible, in order. The size of a set of pages is only known by
 * saving it (pages share fonts and images, so sizes do not add up), so each
 * part is found by trying: a first guess from the bytes per page seen so far,
 * doubling while it fits, then halving the gap between the longest run that
 * fitted and the shortest that did not. Every part returned has been saved and
 * measured, so each one is truly under the target, except a single page that
 * is larger than the target on its own: it becomes a part by itself, marked
 * `oversize`.
 */
export async function planParts(
  pageCount: number,
  target: number,
  probe: Probe,
  bytesPerPage: number,
  hooks: Hooks = {},
): Promise<Part[]> {
  const parts: Part[] = [];
  let perPage = Math.max(1, bytesPerPage);
  let start = 0;
  while (start < pageCount) {
    hooks.signal?.throwIfAborted();
    hooks.onProgress?.(start, pageCount);
    // `good` is the last page of the longest run known to fit (start - 1: none yet);
    // `failed` the last page of the shortest run known not to (pageCount: none yet).
    let good = start - 1;
    let goodData: Uint8Array<ArrayBuffer> | undefined;
    let failed = pageCount;
    let singleData: Uint8Array<ArrayBuffer> | undefined;
    const tryEnd = async (end: number): Promise<boolean> => {
      hooks.signal?.throwIfAborted();
      const bytes = await probe(start, end);
      if (bytes.length <= target) {
        good = end;
        goodData = bytes;
        return true;
      }
      failed = end;
      if (end === start) singleData = bytes;
      return false;
    };

    let step = Math.max(1, Math.floor(target / perPage));
    while (failed === pageCount && good < pageCount - 1) {
      const end = Math.min(pageCount - 1, good + step);
      if (!(await tryEnd(end))) break;
      step *= 2;
    }
    while (failed - good > 1 && failed < pageCount) {
      await tryEnd(Math.floor((good + failed) / 2));
    }

    if (goodData && good >= start) {
      parts.push({ first: start, last: good, data: goodData, oversize: false });
      perPage = Math.max(1, goodData.length / (good - start + 1));
      start = good + 1;
    } else {
      const data = singleData ?? (await probe(start, start));
      parts.push({ first: start, last: start, data, oversize: true });
      start += 1;
    }
  }
  hooks.onProgress?.(pageCount, pageCount);
  return parts;
}

/** "Report.pdf" as part 2 of 5: "Report-part-2-of-5.pdf", flagged when over the limit. */
export function partNames(fileName: string, parts: readonly Pick<Part, 'oversize'>[]): string[] {
  return parts.map((part, index) =>
    pdfFileName(
      fileName,
      part.oversize
        ? s.oversizeSuffix(index + 1, parts.length)
        : s.partSuffix(index + 1, parts.length),
    ),
  );
}

export type NamedPart = Part & { name: string };

/** Splits a PDF into parts that each stay under the size chosen. Pages are copied, not re-encoded. */
export async function splitBySize(
  data: Uint8Array<ArrayBuffer>,
  fileName: string,
  options: Options,
  hooks: Hooks = {},
): Promise<NamedPart[]> {
  const target = targetBytes(options);
  if (data.byteLength <= target) {
    throw new ToolError(s.alreadySmall(target), { detail: s.alreadySmallDetail(data.byteLength) });
  }
  const source = await openPdf(data);
  const pageCount = source.getPageCount();
  const probe: Probe = async (first, last) =>
    savePdf(
      await copyPages(
        source,
        Array.from({ length: last - first + 1 }, (_, offset) => first + offset),
        { signal: hooks.signal },
      ),
    );
  const parts = await planParts(pageCount, target, probe, data.byteLength / pageCount, hooks);
  const names = partNames(fileName, parts);
  return parts.map((part, index) => ({ ...part, name: names[index] ?? fileName }));
}

export async function countPages(data: Uint8Array | ArrayBuffer): Promise<number> {
  return (await openPdf(data)).getPageCount();
}
