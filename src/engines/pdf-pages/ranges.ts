import { ToolError } from '@/lib/errors';
import { s } from './strings';

/** The most page indices one selection may produce, repeats included. */
export const MAX_SELECTION = 100_000;

export type RangeOptions = {
  /** Allow a page to be listed more than once ("1, 1, 2"). Default false: a repeat is an error. */
  allowDuplicates?: boolean;
  /** Allow ranges written high to low ("5-2" gives 5, 4, 3, 2). Default false: an error. */
  allowDescending?: boolean;
};

const KEYWORDS = new Set(['odd', 'even', 'all']);
const RANGE = /^(\d+|last)?\s*(?:(-|to)\s*(\d+|last)?)?$/;

/**
 * Turns a page selection such as "1-3, 5, 8-" into zero-based page indices,
 * in the order written. Page numbers are 1-based, as people count.
 *
 * Groups are separated by commas, semicolons or line breaks. Each group is one
 * of: a page (`7`), a range (`2-5`, `2 to 5`, en or em dash too), an open
 * range (`8-` to the last page, `-3` from the first), `last` (alone or as a
 * range end: `5-last`), or one of the words `odd`, `even` and `all`. Letters
 * are case-insensitive and full-width digits are read as digits.
 *
 * Throws a ToolError naming the group at fault: malformed, page 0, past the
 * end, running backwards (unless allowed), repeating a page (unless allowed),
 * matching nothing, or selecting more than MAX_SELECTION pages.
 */
export function parsePageRanges(
  spec: string,
  pageCount: number,
  options: RangeOptions = {},
): number[] {
  if (!(pageCount >= 1)) throw new ToolError(s.noPages);
  const groups = spec
    .split(/[,;\n\r]+/)
    .map((group) => group.trim())
    .filter((group) => group !== '');
  if (groups.length === 0) throw new ToolError(s.enterPages, { detail: s.rangeExample });

  const result: number[] = [];
  const seen = new Set<number>();
  const add = (token: string, first: number, last: number, step: number): void => {
    const count = Math.floor(Math.abs(last - first) / step) + 1;
    if (result.length + count > MAX_SELECTION) {
      throw new ToolError(s.tooMany(MAX_SELECTION), { detail: s.tooManyDetail });
    }
    const direction = last >= first ? 1 : -1;
    for (let page = first; direction > 0 ? page <= last : page >= last; page += step * direction) {
      if (!options.allowDuplicates) {
        if (seen.has(page)) throw new ToolError(s.repeats(token, page), { detail: s.listEachOnce });
        seen.add(page);
      }
      result.push(page - 1);
    }
  };

  for (const token of groups) {
    const plain = token
      .normalize('NFKC')
      .toLowerCase()
      .replace(/[‐-―−]/g, '-')
      .replace(/\s+/g, ' ');

    if (KEYWORDS.has(plain)) {
      const first = plain === 'even' ? 2 : 1;
      if (first > pageCount) throw new ToolError(s.selectsNothing(token));
      const step = plain === 'all' ? 1 : 2;
      add(token, first, first + Math.floor((pageCount - first) / step) * step, step);
      continue;
    }

    const match = RANGE.exec(plain);
    const [, startText, dash, endText] = match ?? [];
    if (!match || (startText === undefined && endText === undefined)) {
      throw new ToolError(s.notAPageOrRange(token), { detail: s.rangeHelp });
    }
    const read = (text: string | undefined, fallback: number): number =>
      text === undefined ? fallback : text === 'last' ? pageCount : Number(text);
    const first = read(startText, 1);
    const last = dash === undefined ? first : read(endText, pageCount);

    if (first < 1 || last < 1) {
      throw new ToolError(s.notAPageNumber(token), { detail: s.pagesStartAt1 });
    }
    if (first > pageCount || last > pageCount) {
      throw new ToolError(s.pastTheEnd(token), { detail: s.documentHas(pageCount) });
    }
    if (first > last && !options.allowDescending) {
      throw new ToolError(s.runsBackwards(token), { detail: s.lowerFirst });
    }
    add(token, first, last, 1);
  }
  return result;
}
