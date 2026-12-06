import {
  groupBlocks,
  headingLevels,
  layoutLines,
  type PdfTextPage,
  type TextBlock,
} from '@/engines/pdf-text';
import { ToolError } from '@/lib/errors';
import { code } from '@/lib/strings';
import type { Options } from './options';
import { s } from './strings';

const ESCAPES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

/** Escapes text for an element or a quoted attribute. */
export function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (character) => ESCAPES[character] ?? character);
}

// Characters HTML forbids even when escaped: controls other than tab, line
// feed and carriage return, and lone surrogate halves.
const forbidden = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]|\p{Cs}/gu;

function clean(text: string): string {
  return text.replace(forbidden, '');
}

export type Section =
  { kind: 'heading'; level: number; text: string } | { kind: 'paragraph'; text: string };

/**
 * The document as headings and paragraphs, page by page. Lines are rebuilt
 * from positions and grouped into paragraphs; with `headings` on, short
 * blocks set clearly larger than the body text become headings, with levels
 * that agree across the whole document.
 */
export function documentSections(
  pages: readonly PdfTextPage[],
  options: Pick<Options, 'headings'>,
): Section[][] {
  const perPage: TextBlock[][] = pages.map((page) => groupBlocks(layoutLines(page.runs)));
  const all = perPage.flat();
  const levels = options.headings ? headingLevels(all) : all.map(() => 0);
  let index = 0;
  return perPage.map((blocks) =>
    blocks.flatMap((block): Section[] => {
      const level = levels[index] ?? 0;
      index += 1;
      const text = clean(block.text).trim();
      if (text === '') return [];
      return level > 0 ? [{ kind: 'heading', level, text }] : [{ kind: 'paragraph', text }];
    }),
  );
}

/** "Report.pdf" -> "Report.html". */
export function htmlFileName(pdfName: string): string {
  return `${pdfName.replace(/\.pdf$/i, '').trim() || 'document'}.html`;
}

/** The title for the page: the PDF's own, or its file name without the extension. */
export function documentTitle(declared: string | null, pdfName: string): string {
  const fromFile = pdfName.replace(/\.pdf$/i, '').trim();
  return clean(declared?.trim() || fromFile || 'document');
}

const STYLE = code`body{max-width:42rem;margin:2rem auto;padding:0 1rem;font:1rem/1.6 system-ui,sans-serif;color:#1a1a1a;background:#fff}h1,h2,h3{line-height:1.25}hr{margin:2.5rem 0;border:0;border-top:1px solid #ccc}`;

/**
 * A complete, standalone HTML document. Every piece of text from the PDF is
 * escaped, so nothing in the file can add markup or script. A document with
 * no text on any page is refused: it is almost always a scan.
 */
export function documentHtml(
  pages: readonly PdfTextPage[],
  title: string,
  options: Options,
): string {
  const sections = documentSections(pages, options);
  if (sections.every((page) => page.length === 0)) {
    throw new ToolError(s.noText, { detail: s.noTextHelp });
  }
  const separator = options.pageBreaks ? code`\n<hr>\n` : '\n';
  const body = sections
    .filter((page) => page.length > 0 || options.pageBreaks)
    .map((page) =>
      page
        .map((section) =>
          section.kind === 'heading'
            ? code`<h${section.level}>${escapeHtml(section.text)}</h${section.level}>`
            : code`<p>${escapeHtml(section.text)}</p>`,
        )
        .join('\n'),
    )
    .join(separator)
    .replace(/\n{2,}/g, '\n');
  return code`<!doctype html>
<html>
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(title)}</title>
<style>${STYLE}</style>
</head>
<body>
${body}
</body>
</html>
`;
}
