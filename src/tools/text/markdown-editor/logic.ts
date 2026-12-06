import {
  firstHeading,
  htmlDocument,
  markdownToCleanHtml,
  type MarkdownOptions,
} from '@/engines/markdown';
import { code } from '@/lib/strings';

/** Text with a selection, as a textarea holds it: [start, end) in UTF-16 units. */
export type Edit = { text: string; start: number; end: number };

export type FormatAction =
  | 'bold'
  | 'italic'
  | 'strike'
  | 'code'
  | 'link'
  | 'heading'
  | 'quote'
  | 'bullets'
  | 'numbers'
  | 'tasks'
  | 'codeBlock'
  | 'table';

const WRAPS: Partial<Record<FormatAction, string>> = {
  bold: '**',
  italic: '*',
  strike: '~~',
  code: '`',
};

/** Wraps the selection in a marker, or removes the marker when it is already there. */
function toggleWrap({ text, start, end }: Edit, marker: string): Edit {
  const size = marker.length;
  const char = marker.charAt(0);
  let runBefore = 0;
  while (text.charAt(start - runBefore - 1) === char && start - runBefore - 1 >= 0) runBefore += 1;
  let runAfter = 0;
  while (text.charAt(end + runAfter) === char) runAfter += 1;
  // A single * is italic only in an odd run: in **bold** the two stars are bold.
  const present =
    marker === '*'
      ? runBefore % 2 === 1 && runAfter % 2 === 1
      : runBefore >= size && runAfter >= size;
  if (present) {
    return {
      text: text.slice(0, start - size) + text.slice(start, end) + text.slice(end + size),
      start: start - size,
      end: end - size,
    };
  }
  const selected = text.slice(start, end);
  if (selected.length >= size * 2 && selected.startsWith(marker) && selected.endsWith(marker)) {
    const inner = selected.slice(size, selected.length - size);
    return {
      text: text.slice(0, start) + inner + text.slice(end),
      start,
      end: start + inner.length,
    };
  }
  return {
    text: text.slice(0, start) + marker + selected + marker + text.slice(end),
    start: start + size,
    end: end + size,
  };
}

/** The start of the first selected line and the end of the last. */
function lineSpan(text: string, start: number, end: number): [number, number] {
  const from = text.lastIndexOf('\n', start - 1) + 1;
  // A selection that ends at the very start of a line does not include that line.
  const last = end > start && text.charAt(end - 1) === '\n' ? end - 1 : end;
  const next = text.indexOf('\n', last);
  return [from, next === -1 ? text.length : next];
}

/** Rewrites every selected line and selects the result. */
function mapLines(edit: Edit, rewrite: (lines: string[]) => string[]): Edit {
  const [from, to] = lineSpan(edit.text, edit.start, edit.end);
  const block = rewrite(edit.text.slice(from, to).split('\n')).join('\n');
  return {
    text: edit.text.slice(0, from) + block + edit.text.slice(to),
    start: from,
    end: from + block.length,
  };
}

const BULLET = /^(\s*)[-*+] (?!\[[ xX]\] )/;
const TASK = /^(\s*)[-*+] \[[ xX]\] /;
const NUMBER = /^(\s*)\d+[.)] /;
const QUOTE = /^> ?/;
const HEADING = /^(#{1,6}) /;

/** Adds a list or quote prefix to every line, or removes it when every line has it. */
function toggleLinePrefix(
  edit: Edit,
  test: RegExp,
  add: (line: string, index: number) => string,
): Edit {
  return mapLines(edit, (lines) => {
    const content = lines.filter((line) => line.trim() !== '');
    const all = content.length > 0 && content.every((line) => test.test(line));
    if (all) {
      return lines.map((line) =>
        line.replace(test, (_match, indent?: string) => (typeof indent === 'string' ? indent : '')),
      );
    }
    let index = 0;
    return lines.map((line) => {
      if (line.trim() === '') return line;
      // Turning a bulleted list into a numbered one (or the reverse) replaces the old marker.
      const bare = line
        .replace(TASK, '$1')
        .replace(BULLET, '$1')
        .replace(NUMBER, '$1')
        .replace(QUOTE, '');
      const result = add(bare, index);
      index += 1;
      return result;
    });
  });
}

/** One more heading level on the first line, up to ###, then back to none. */
function cycleHeading(edit: Edit): Edit {
  return mapLines(edit, (lines) => {
    const level = HEADING.exec(lines[0] ?? '')?.[1]?.length ?? 0;
    const next = level >= 3 ? 0 : level + 1;
    return lines.map((line) => {
      const bare = line.replace(HEADING, '');
      return next === 0 || bare.trim() === '' ? bare : `${'#'.repeat(next)} ${bare}`;
    });
  });
}

/** Text placed on lines of its own, with a blank line before and after where needed. */
function insertBlock({ text, start, end }: Edit, block: string, select: [number, number]): Edit {
  const before = text.slice(0, start);
  const after = text.slice(end);
  const lead =
    before === '' ? '' : before.endsWith('\n\n') ? '' : before.endsWith('\n') ? '\n' : '\n\n';
  const tail =
    after === '' ? '\n' : after.startsWith('\n\n') ? '' : after.startsWith('\n') ? '\n' : '\n\n';
  const at = before.length + lead.length;
  return { text: before + lead + block + tail + after, start: at + select[0], end: at + select[1] };
}

const URL_PLACEHOLDER = 'https://';

/** Applies a toolbar action to the text and gives the new selection. */
export function applyFormat(
  edit: Edit,
  action: FormatAction,
  placeholders: { linkText: string; cell: string },
): Edit {
  const marker = WRAPS[action];
  if (marker) return toggleWrap(edit, marker);
  const { text, start, end } = edit;
  const selected = text.slice(start, end);
  switch (action) {
    case 'link': {
      const label = selected || placeholders.linkText;
      const link = code`[${label}](${URL_PLACEHOLDER})`;
      const result = text.slice(0, start) + link + text.slice(end);
      // With text selected, select the address to type over; otherwise the label.
      return selected
        ? {
            text: result,
            start: start + label.length + 3,
            end: start + label.length + 3 + URL_PLACEHOLDER.length,
          }
        : { text: result, start: start + 1, end: start + 1 + label.length };
    }
    case 'heading':
      return cycleHeading(edit);
    case 'quote':
      return toggleLinePrefix(edit, QUOTE, (line) => code`> ${line}`);
    case 'bullets':
      return toggleLinePrefix(edit, BULLET, (line) => code`- ${line}`);
    case 'numbers':
      return toggleLinePrefix(edit, NUMBER, (line, i) => code`${i + 1}. ${line}`);
    case 'tasks':
      return toggleLinePrefix(edit, TASK, (line) => code`- [ ] ${line}`);
    case 'codeBlock': {
      const body = selected.replace(/\n$/, '');
      return insertBlock(edit, code`\`\`\`\n${body}\n\`\`\``, [4, 4 + body.length]);
    }
    case 'table': {
      const c = placeholders.cell;
      const table = code`| ${c} | ${c} |\n| --- | --- |\n| ${c} | ${c} |`;
      return insertBlock(edit, table, [2, 2 + c.length]);
    }
    default:
      return edit;
  }
}

/** A complete, cleaned HTML page for the Markdown, titled after its first heading. */
export async function exportHtml(
  source: string,
  options: MarkdownOptions,
  fallbackTitle: string,
): Promise<string> {
  const body = await markdownToCleanHtml(source, options);
  return htmlDocument(body, firstHeading(source) || fallbackTitle);
}

/** A file name from the first heading: "Release notes 2.4" becomes release-notes-2-4. */
export function fileStem(source: string, fallback: string): string {
  const stem = firstHeading(source)
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)
    .replace(/-+$/, '');
  return stem || fallback;
}
