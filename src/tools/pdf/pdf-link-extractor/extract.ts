import { layoutLines, toRuns } from '@/engines/pdf-text';
import { openPdf, type PDFDocumentProxy } from '@/lib/vendor/pdfjs';
import {
  annotationTarget,
  findTextUrls,
  MAX_LINKS,
  type FoundLink,
  type LinkAnnotation,
} from './logic';

export type Extracted = { pageCount: number; links: FoundLink[]; truncated: boolean };

/** One-based page number of a destination, or null when it leads nowhere. */
async function pageOfDestination(pdf: PDFDocumentProxy, dest: unknown): Promise<number | null> {
  try {
    const explicit = typeof dest === 'string' ? await pdf.getDestination(dest) : dest;
    if (!Array.isArray(explicit) || explicit.length === 0) return null;
    const target: unknown = explicit[0];
    if (typeof target === 'number') {
      return Number.isInteger(target) && target >= 0 && target < pdf.numPages ? target + 1 : null;
    }
    if (target && typeof target === 'object' && 'num' in target && 'gen' in target) {
      return (await pdf.getPageIndex(target as { num: number; gen: number })) + 1;
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Reads every page's link annotations and, when asked, the addresses written
 * in its text. Text is read once whatever the options, so switching them later
 * needs no second pass. Takes over `data`.
 */
export async function extractLinks(
  data: Uint8Array,
  hooks: {
    signal: AbortSignal;
    onLoading: () => void;
    onPage: (page: number, pages: number) => void;
  },
): Promise<Extracted> {
  hooks.onLoading();
  const pdf = await openPdf(data);
  try {
    const links: FoundLink[] = [];
    let truncated = false;
    const add = (link: FoundLink) => {
      if (links.length >= MAX_LINKS) truncated = true;
      else links.push(link);
    };
    for (let number = 1; number <= pdf.numPages && !truncated; number += 1) {
      hooks.signal.throwIfAborted();
      hooks.onPage(number, pdf.numPages);
      const page = await pdf.getPage(number);
      try {
        const annotations = (await page.getAnnotations({ intent: 'display' })) as LinkAnnotation[];
        for (const annotation of annotations) {
          const target = annotationTarget(annotation);
          if (target === null) continue;
          if ('dest' in target) {
            add({
              page: number,
              source: 'link',
              toPage: await pageOfDestination(pdf, target.dest),
            });
          } else add({ page: number, source: 'link', ...target });
        }
        const content = await page.getTextContent();
        for (const line of layoutLines(toRuns(content.items))) {
          for (const uri of findTextUrls(line.text)) add({ page: number, source: 'text', uri });
        }
      } finally {
        page.cleanup();
      }
    }
    return { pageCount: pdf.numPages, links, truncated };
  } finally {
    await pdf.loadingTask.destroy();
  }
}
