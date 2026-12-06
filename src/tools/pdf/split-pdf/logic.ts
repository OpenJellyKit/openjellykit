import { ToolError } from '@/lib/errors';
import { openPdf } from '@/lib/vendor/pdfjs';
import { pageCopier } from './copy-pages';
import { s } from './strings';

export type SplitMode = 'ranges' | 'each' | 'chunks';

export type SplitOptions = {
  mode: SplitMode;
  /** For `ranges`: e.g. "1-3, 7, 10-". */
  ranges: string;
  /** For `ranges`: put every group into a single output file. */
  combine: boolean;
  /** For `chunks`: pages per output file. */
  chunkSize: number;
};

/** One output document: its 0-based page indexes and a label for its file name. */
export type PageGroup = { pages: number[]; label: string };

function rangeLabel(first: number, last: number): string {
  return first === last ? `page-${first}` : `pages-${first}-${last}`;
}

/**
 * Parses "1-3, 7, 10-" into groups of 0-based page indexes. Page numbers are
 * 1-based as people see them. Open ranges are allowed at either end.
 */
export function parseRanges(text: string, pageCount: number): PageGroup[] {
  const parts = text
    .split(/[,;\n]+/)
    .map((part) => part.trim())
    .filter(Boolean);
  if (parts.length === 0) {
    throw new ToolError(s.enterThePagesToExtract, { detail: s.forExample137 });
  }

  return parts.map((part) => {
    const match = /^(\d*)\s*(?:(-|–|—|to)\s*(\d*))?$/i.exec(part);
    if (!match || (match[1] === '' && (match[3] ?? '') === '')) {
      throw new ToolError(s.isNotAPageRange(part), {
        detail: s.useNumbersAndDashes,
      });
    }
    const [, startText = '', dash, endText = ''] = match;
    const first = startText === '' ? 1 : Number(startText);
    const last = dash === undefined ? first : endText === '' ? pageCount : Number(endText);

    if (first < 1 || last < 1) {
      throw new ToolError(s.isNotAPageRange(part), { detail: s.pageNumbersStartAt1 });
    }
    if (first > last) {
      throw new ToolError(s.runsBackwards(part), {
        detail: s.writeTheLowerPageNumber,
      });
    }
    if (last > pageCount) {
      throw new ToolError(s.goesPastTheEnd(part), {
        detail: s.thisPdfHas(pageCount),
      });
    }
    const pages = Array.from({ length: last - first + 1 }, (_, offset) => first - 1 + offset);
    return { pages, label: rangeLabel(first, last) };
  });
}

/** Works out which pages go into which output file. */
export function planSplit(options: SplitOptions, pageCount: number): PageGroup[] {
  if (pageCount < 1) throw new ToolError(s.thisPdfHasNoPages);
  switch (options.mode) {
    case 'each':
      return Array.from({ length: pageCount }, (_, index) => ({
        pages: [index],
        label: rangeLabel(index + 1, index + 1),
      }));
    case 'chunks': {
      const size = Math.floor(options.chunkSize);
      if (!(size >= 1)) throw new ToolError(s.pagesPerFileMust);
      const groups: PageGroup[] = [];
      for (let start = 0; start < pageCount; start += size) {
        const end = Math.min(pageCount, start + size);
        groups.push({
          pages: Array.from({ length: end - start }, (_, offset) => start + offset),
          label: rangeLabel(start + 1, end),
        });
      }
      return groups;
    }
    case 'ranges': {
      const groups = parseRanges(options.ranges, pageCount);
      if (!options.combine) return groups;
      return [{ pages: groups.flatMap((group) => group.pages), label: s.extracted }];
    }
  }
}

export type SplitOutput = { name: string; data: Uint8Array<ArrayBuffer>; pages: number };

/**
 * Says why an encrypted PDF was turned away. pdf-lib refuses them all alike,
 * but only some ask for a password. The rest open freely and are encrypted to
 * restrict printing, copying or editing, so "remove the password" would send
 * the person looking for one that does not exist. pdf.js can open that kind,
 * which is how the two are told apart.
 */
async function describeEncrypted(
  data: Uint8Array | ArrayBuffer,
  cause: unknown,
): Promise<ToolError> {
  try {
    // openPdf takes over the buffer it is given, so it gets a copy.
    const pdf = await openPdf(data.slice(0));
    await pdf.loadingTask.destroy();
  } catch (failure) {
    const reason = failure instanceof Error ? failure.cause : undefined;
    if (reason instanceof Error && reason.name === 'PasswordException') {
      return new ToolError(s.thisPdfIsPasswordProtected, {
        detail: s.removeThePasswordFirst,
        cause,
      });
    }
    // The reader could not say either way, so claim no more than is known.
    return new ToolError(s.encrypted, {
      detail: s.cannotReadEncrypted,
      cause,
    });
  }
  return new ToolError(s.encrypted, {
    detail: s.restrictedEncrypted,
    cause,
  });
}

/** Splits a PDF. Each group of pages becomes its own document. */
export async function splitPdf(
  data: Uint8Array | ArrayBuffer,
  fileName: string,
  options: SplitOptions,
  hooks: { signal?: AbortSignal; onProgress?: (done: number, total: number) => void } = {},
): Promise<SplitOutput[]> {
  const { PDFDocument } = await import('pdf-lib');
  let source;
  try {
    source = await PDFDocument.load(data, { updateMetadata: false });
  } catch (cause) {
    if (cause instanceof Error && /encrypt/i.test(cause.message)) {
      throw await describeEncrypted(data, cause);
    }
    throw new ToolError(s.thatFileCouldNot, {
      detail: s.itMayBeDamaged,
      cause,
    });
  }

  const groups = planSplit(options, source.getPageCount());
  const base = fileName.replace(/\.pdf$/i, '') || 'document';
  const copyPages = await pageCopier(source);
  const outputs: SplitOutput[] = [];
  for (const [index, group] of groups.entries()) {
    hooks.signal?.throwIfAborted();
    hooks.onProgress?.(index, groups.length);
    const part = await PDFDocument.create();
    for (const page of copyPages(part, group.pages)) part.addPage(page);
    outputs.push({
      name: `${base}-${group.label}.pdf`,
      data: (await part.save()) as Uint8Array<ArrayBuffer>,
      pages: group.pages.length,
    });
  }
  return outputs;
}
