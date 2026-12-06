/**
 * Plain text to blocks, and the same-origin font loader.
 */
import { ToolError } from '@/lib/errors';
import { absoluteVendorUrl, vendorUrls } from '@/lib/vendor/urls';
import type { Block } from './model';
import { s } from './strings';

export type PlainTextOptions = {
  /**
   * Keep every line break as it is (code, poems, logs), or join the lines of
   * each paragraph and let them wrap (text from emails and editors that break
   * lines at a fixed width).
   */
  keepLineBreaks: boolean;
};

/**
 * Lines per block when line breaks are kept. Blocks give the layout points to
 * report progress at and keep each one small; with no space between blocks
 * the joins are invisible.
 */
const LINES_PER_BLOCK = 200;

/**
 * Plain text as paragraphs. A form feed starts a new page, as printers have
 * always read it. With line breaks kept, blank lines are kept too: set
 * `paragraphSpacing: 0` on the page setup so the page shows exactly the
 * lines of the text.
 */
export function plainTextToBlocks(text: string, options: PlainTextOptions): Block[] {
  const blocks: Block[] = [];
  const pages = text.replace(/\r\n?/g, '\n').split('\f');
  pages.forEach((page, pageIndex) => {
    if (pageIndex > 0) blocks.push({ type: 'pageBreak' });
    if (options.keepLineBreaks) {
      const lines = page.replace(/\n$/, '').split('\n');
      if (page === '') return;
      for (let start = 0; start < lines.length; start += LINES_PER_BLOCK) {
        const chunk = lines.slice(start, start + LINES_PER_BLOCK).join('\n');
        blocks.push({ type: 'paragraph', inlines: [{ text: chunk }] });
      }
      return;
    }
    for (const paragraph of page.split(/\n[ \t]*\n/)) {
      const joined = paragraph
        .split('\n')
        .map((line) => line.trim())
        .filter((line) => line !== '')
        .join(' ');
      if (joined !== '') blocks.push({ type: 'paragraph', inlines: [{ text: joined }] });
    }
  });
  return blocks;
}

/**
 * Loads a Liberation Sans file from the copy pdf.js already serves under
 * /vendor/. Works in a worker. Once fetched, the service worker keeps it (and
 * the rest of pdf.js's files) for offline use.
 */
export async function loadVendorFont(file: string, signal?: AbortSignal): Promise<Uint8Array> {
  const url = absoluteVendorUrl(`${vendorUrls.pdfjs.standardFonts}${file}`);
  let response: Response;
  try {
    // eslint-disable-next-line no-restricted-globals -- a font file from this site's own /vendor/ folder, never user data or another origin
    response = await fetch(url, { signal });
  } catch (cause) {
    signal?.throwIfAborted();
    throw new ToolError(s.fontUnavailable, { cause });
  }
  if (!response.ok) throw new ToolError(s.fontUnavailable);
  return new Uint8Array(await response.arrayBuffer());
}
