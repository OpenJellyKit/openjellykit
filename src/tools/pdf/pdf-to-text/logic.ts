import { layoutText, streamText, type PdfTextPage } from '@/engines/pdf-text';
import { ToolError } from '@/lib/errors';
import type { Options } from './options';
import { s } from './strings';

/** One page's text in the chosen reading order, tidied. */
export function pageText(page: PdfTextPage, order: Options['order']): string {
  return order === 'layout' ? layoutText(page.runs) : streamText(page.runs);
}

/**
 * The whole document as plain text, pages in order, separated as chosen. A
 * document with no text on any page is refused: it is almost always a scan.
 */
export function documentText(pages: readonly PdfTextPage[], options: Options): string {
  const texts = pages.map((page) => pageText(page, options.order));
  if (texts.every((text) => text.trim() === '')) {
    throw new ToolError(s.noText, { detail: s.noTextHelp });
  }
  switch (options.between) {
    case 'marker':
      return `${pages
        .map((page, index) => {
          const text = texts[index] ?? '';
          return text === '' ? s.pageMarker(page.number) : `${s.pageMarker(page.number)}\n${text}`;
        })
        .join('\n\n')}\n`;
    case 'formfeed':
      return `${texts.join('\n\f')}\n`;
    default:
      return `${texts.filter((text) => text !== '').join('\n\n')}\n`;
  }
}

/** "Report.pdf" -> "Report.txt". */
export function textFileName(pdfName: string): string {
  return `${pdfName.replace(/\.pdf$/i, '').trim() || 'document'}.txt`;
}
