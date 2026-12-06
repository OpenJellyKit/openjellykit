import { renderMarkdown } from '@/engines/markdown';
import {
  htmlToBlocks,
  pageSetup,
  plainTextToBlocks,
  type Block,
  type PageSetup,
} from '@/engines/pdf-compose';
import { ToolError } from '@/lib/errors';
import { baseName, extensionOf } from '@/lib/files';
import type { Options } from './options';
import { s } from './strings';

export type Format = Options['format'];

export type NamedBytes = { name: string; bytes: Uint8Array };

export type Source = {
  blocks: Block[];
  /** Sentences about images that were left out. */
  notes: string[];
  /** A title for the PDF's metadata: the first heading, when there is one. */
  title?: string;
};

export const MAX_IMAGES = 100;

/** The format a file's name suggests, or null when it says nothing. */
export function formatFromName(name: string): Format | null {
  const extension = extensionOf(name);
  if (extension === 'md' || extension === 'markdown') return 'markdown';
  if (extension === 'html' || extension === 'htm') return 'html';
  if (extension === 'txt' || extension === 'text' || extension === 'log') return 'text';
  return null;
}

/** Matches an image the document names (`img/photo.jpg`, `./Photo.JPG`) to an added file, by file name. */
export function imageResolver(
  images: readonly NamedBytes[],
): (src: string) => Uint8Array | undefined {
  const byName = new Map<string, Uint8Array>();
  for (const image of images) byName.set(image.name.toLowerCase(), image.bytes);
  return (src) => {
    let path = src.split(/[?#]/)[0] ?? '';
    try {
      path = decodeURIComponent(path);
    } catch {
      // A stray % is part of the name.
    }
    const name = path.split(/[\\/]/).pop()?.toLowerCase() ?? '';
    return byName.get(name);
  };
}

function firstHeading(blocks: readonly Block[]): string | undefined {
  for (const block of blocks) {
    if (block.type === 'heading') {
      const text = block.inlines
        .map((run) => run.text)
        .join('')
        .replace(/\s+/g, ' ')
        .trim();
      if (text !== '') return text.slice(0, 200);
    }
  }
  return undefined;
}

/**
 * The text as blocks, by format. Markdown and HTML need a browser (or a DOM in
 * tests): they are rendered, sanitised and mapped to blocks on the main thread.
 */
export async function sourceBlocks(
  text: string,
  options: Pick<Options, 'format' | 'lineBreaks'>,
  images: readonly NamedBytes[] = [],
  signal?: AbortSignal,
): Promise<Source> {
  if (text.trim() === '') throw new ToolError(s.nothingToWrite);
  if (options.format === 'text') {
    return {
      blocks: plainTextToBlocks(text, { keepLineBreaks: options.lineBreaks === 'keep' }),
      notes: [],
    };
  }
  const html =
    options.format === 'markdown' ? await renderMarkdown(text, { gfm: true, breaks: false }) : text;
  const result = await htmlToBlocks(html, { resolveImage: imageResolver(images), signal });
  if (result.blocks.length === 0) throw new ToolError(s.nothingToWrite);
  const notes: string[] = [];
  if (result.remoteImages > 0) notes.push(s.remoteImages(result.remoteImages));
  if (result.missingImages > 0) notes.push(s.missingImages(result.missingImages));
  if (result.unreadableImages > 0) notes.push(s.unreadableImages(result.unreadableImages));
  const title = firstHeading(result.blocks);
  return { blocks: result.blocks, notes, ...(title ? { title } : {}) };
}

/** Page setup from the options. Plain text with kept line breaks shows its blank lines exactly. */
export function setupFor(options: Options, title?: string): PageSetup {
  const footer =
    options.pageNumbers === 'number'
      ? s.pageNumberOnly
      : options.pageNumbers === 'number-of-total'
        ? s.pageNumberTemplate
        : undefined;
  const plain = options.format === 'text';
  return pageSetup({
    paper: options.paper,
    orientation: options.orientation,
    marginMm: options.margin,
    fontSize: options.fontSize,
    lineHeight: options.lineHeight,
    ...(plain && options.font === 'monospace' ? { monospace: true } : {}),
    ...(plain && options.lineBreaks === 'keep' ? { paragraphSpacing: 0 } : {}),
    ...(footer ? { footer } : {}),
    ...(title ? { title } : {}),
  });
}

/** The PDF's file name: the opened file's name, or one from the format. */
export function pdfName(fileName: string | null, format: Format): string {
  if (fileName) return `${baseName(fileName)}.pdf`;
  if (format === 'markdown') return 'markdown.pdf';
  if (format === 'html') return 'page.pdf';
  return 'text.pdf';
}
