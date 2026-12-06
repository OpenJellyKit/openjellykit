import {
  isReordered,
  livePages,
  pdfFileName,
  type PageEntry,
  type PageList,
} from '@/engines/pdf-pages';
import { ToolError } from '@/lib/errors';
import { code } from '@/lib/strings';
import { s } from './strings';

/** How many groups of the new order are spelled out before the rest is summed up. */
const SHOWN_GROUPS = 8;

/**
 * Page numbers as the shortest list of pages and ranges that gives them in
 * this order: [5, 1, 2, 3, 4, 9, 8, 7] is ["5", "1-4", "9-7"]. A range may run
 * downwards. The result reads the way the range tools take a page list.
 */
export function orderGroups(numbers: readonly number[]): string[] {
  const groups: string[] = [];
  let at = 0;
  while (at < numbers.length) {
    const first = numbers[at] as number;
    const step = (numbers[at + 1] as number | undefined) === first + 1 ? 1 : -1;
    let end = at;
    while (end + 1 < numbers.length && numbers[end + 1] === (numbers[end] as number) + step) {
      end += 1;
    }
    groups.push(end === at ? String(first) : code`${first}-${numbers[end] as number}`);
    at = end + 1;
  }
  return groups;
}

/** The line beside the button: the new order, once it differs from the file's. */
export function orderNote(list: PageList): string | undefined {
  if (!isReordered(list)) return undefined;
  const pages = livePages(list);
  const groups = orderGroups(pages.map((page) => page.pageIndex + 1));
  return groups.length <= SHOWN_GROUPS
    ? s.newOrder(groups.join(', '))
    : s.newOrderLong(groups.slice(0, SHOWN_GROUPS).join(', '), pages.length);
}

/**
 * What to write: every page, in the order shown, as "<name>-reordered.pdf".
 * Refuses while the order is still the file's own: the result would be a copy.
 */
export function reorderPlan(
  list: PageList,
  fileName: string,
): { files: { name: string; pages: PageEntry[] }[] } {
  if (!isReordered(list)) throw new ToolError(s.unchanged, { detail: s.unchangedDetail });
  return { files: [{ name: pdfFileName(fileName, s.suffix), pages: livePages(list) }] };
}
