import {
  isChanged,
  livePages,
  pdfFileName,
  splitParts,
  type PageEntry,
  type PageList,
} from '@/engines/pdf-pages';
import { ToolError } from '@/lib/errors';
import { code } from '@/lib/strings';
import { s } from './strings';

export type OrganizerPlan = {
  files: { name: string; pages: PageEntry[] }[];
  /** Set when there are several parts: they are packed into one ZIP of this name. */
  zipName?: string;
};

/** How many PDFs the list will be saved as: one, or one per part when it is split. */
export function partCount(list: PageList): number {
  return Math.max(1, splitParts(list).length);
}

/** The line beside the button. */
export function planNote(list: PageList): string | undefined {
  const pages = livePages(list).length;
  if (pages === 0) return undefined;
  const parts = partCount(list);
  return parts > 1 ? s.noteParts(pages, parts) : s.noteOne(pages);
}

/**
 * The name the result is built on: the file the first kept page comes from,
 * or the first file added when the result opens with a blank page.
 */
function leadingName(list: PageList, names: ReadonlyMap<string, string>): string {
  const first = livePages(list).find((page) => page.source !== null);
  return names.get(first?.source ?? list.sources[0] ?? '') ?? '';
}

/**
 * What to write. Unsplit: every kept page as "<name>-organized.pdf". Split:
 * one PDF per part, "<name>-part-01.pdf" and so on (numbers padded so they
 * sort), to be packed into "<name>-parts.zip".
 *
 * Refuses when no page is left, and when a single file is exactly as it was
 * opened: that would only make a copy.
 */
export function organizerPlan(list: PageList, names: ReadonlyMap<string, string>): OrganizerPlan {
  const parts = splitParts(list);
  if (parts.length === 0) throw new ToolError(s.noPages, { detail: s.noPagesDetail });
  if (!isChanged(list)) throw new ToolError(s.unchanged, { detail: s.unchangedDetail });
  const name = leadingName(list, names);
  const [only] = parts;
  if (parts.length === 1 && only) {
    return { files: [{ name: pdfFileName(name, s.suffix), pages: only }] };
  }
  const digits = Math.max(2, String(parts.length).length);
  return {
    files: parts.map((pages, index) => ({
      name: pdfFileName(name, s.partSuffix(String(index + 1).padStart(digits, '0'))),
      pages,
    })),
    zipName: code`${pdfFileName(name, s.zipSuffix).replace(/\.pdf$/, '')}.zip`,
  };
}
