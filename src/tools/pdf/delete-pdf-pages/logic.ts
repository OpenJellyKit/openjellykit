import { livePages, pdfFileName, type PageEntry, type PageList } from '@/engines/pdf-pages';
import { ToolError } from '@/lib/errors';
import { s } from './strings';

/** How many pages are marked for deletion and how many are left. */
export function countMarked(list: PageList): { deleted: number; kept: number } {
  const kept = livePages(list).length;
  return { deleted: list.pages.length - kept, kept };
}

/** The line beside the button, once anything is marked. */
export function deletionNote(list: PageList): string | undefined {
  const { deleted, kept } = countMarked(list);
  return deleted === 0 ? undefined : s.note(deleted, kept);
}

/**
 * What to write: the pages that are not marked, in the order of the file, as
 * "<name>-pages-deleted.pdf". Refuses when nothing is marked (the result would
 * be the file itself) and when everything is (a PDF needs a page).
 */
export function deletionPlan(
  list: PageList,
  fileName: string,
): { files: { name: string; pages: PageEntry[] }[] } {
  const { deleted, kept } = countMarked(list);
  if (deleted === 0) throw new ToolError(s.nothingMarked, { detail: s.nothingMarkedDetail });
  if (kept === 0) throw new ToolError(s.everythingMarked, { detail: s.everythingMarkedDetail });
  return { files: [{ name: pdfFileName(fileName, s.suffix), pages: livePages(list) }] };
}
