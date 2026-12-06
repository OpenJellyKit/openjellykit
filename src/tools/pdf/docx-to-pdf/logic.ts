import { htmlToBlocks, pageSetup, type Block, type PageSetup } from '@/engines/pdf-compose';
import { ToolError } from '@/lib/errors';
import { baseName, extensionOf } from '@/lib/files';
import { code } from '@/lib/strings';
import type { Options } from './options';
import { s } from './strings';

/** Drawings in these formats come through as images no browser can draw, so they are left out. */
const VECTOR_IMAGES = /\.(?:emf|wmf|emz|wmz)$/i;
const MEDIA = /^word\/media\//i;

export type DocxSummary = { images: number; drawings: number };

/**
 * Most a document may unpack to. Real ones, pictures and all, stay far below
 * it; a file that claims more would exhaust the tab's memory when read.
 */
export const MAX_UNPACKED_BYTES = 500 * 1024 * 1024;

/** Lists the parts of a .docx without unpacking it, and refuses what is not one. */
export async function inspectDocx(bytes: Uint8Array, name: string): Promise<DocxSummary> {
  const { unzipSync } = await import('fflate');
  const names: string[] = [];
  let unpacked = 0;
  try {
    unzipSync(bytes, {
      filter: (file) => {
        names.push(file.name);
        unpacked += file.originalSize;
        return false;
      },
    });
  } catch (cause) {
    // Word saves a password-protected .docx inside the same container an old .doc uses.
    const container = [0xd0, 0xcf, 0x11, 0xe0].every((byte, index) => bytes[index] === byte);
    if (container && extensionOf(name) === 'docx') {
      throw new ToolError(s.protectedDocx(name), { cause });
    }
    throw new ToolError(s.notADocx(name), { cause });
  }
  if (!names.some((part) => part.toLowerCase() === 'word/document.xml')) {
    throw new ToolError(s.notADocx(name));
  }
  if (unpacked > MAX_UNPACKED_BYTES) throw new ToolError(s.unpacksTooLarge(name));
  const media = names.filter((part) => MEDIA.test(part));
  return {
    images: media.length,
    drawings: media.filter((part) => VECTOR_IMAGES.test(part)).length,
  };
}

/** What a file's row says before it is converted. */
export function describeDocx(summary: DocxSummary): string | undefined {
  if (summary.images === 0) return undefined;
  if (summary.drawings > 0) return s.imagesWithDrawings(summary.images, summary.drawings);
  return s.images(summary.images);
}

/** The name a picture goes by in the HTML; its bytes are in `images`. */
const imageName = (index: number) => code`docx-image-${index}`;

/**
 * The document as HTML, each picture in it named (`docx-image-1`) with its
 * bytes kept aside. Inlined as data: URLs, mammoth's default, the pictures of a
 * large document were encoded, sanitised, parsed and decoded again in the page,
 * which stopped responding for more than a second.
 */
export async function docxToHtml(
  bytes: Uint8Array,
  name: string,
): Promise<{ html: string; images: Map<string, Uint8Array> }> {
  const mammoth = (await import('mammoth/mammoth.browser')).default;
  const images = new Map<string, Uint8Array>();
  let count = 0;
  const convertImage = mammoth.images.imgElement(async (image) => {
    count += 1;
    const src = imageName(count);
    // Typed as an ArrayBuffer; the browser build gives a Uint8Array.
    const data: ArrayBuffer | Uint8Array = await image.readAsArrayBuffer();
    const view = data instanceof Uint8Array ? data : new Uint8Array(data);
    // A view of a larger buffer would carry all of it to the worker.
    images.set(src, view.byteLength === view.buffer.byteLength ? view : view.slice());
    return { src };
  });
  try {
    const copy = bytes.slice().buffer;
    const result = await mammoth.convertToHtml({ arrayBuffer: copy }, { convertImage });
    return { html: result.value, images };
  } catch (cause) {
    throw new ToolError(s.protectedDocx(name), { cause });
  }
}

function firstHeading(blocks: readonly Block[]): string | undefined {
  for (const block of blocks) {
    if (block.type !== 'heading') continue;
    const text = block.inlines
      .map((run) => run.text)
      .join('')
      .replace(/\s+/g, ' ')
      .trim();
    if (text !== '') return text.slice(0, 200);
  }
  return undefined;
}

/** A .docx as blocks for the layout, and a title for the PDF. Needs a DOM. */
export async function docxBlocks(
  bytes: Uint8Array,
  name: string,
  signal?: AbortSignal,
): Promise<{ blocks: Block[]; title: string }> {
  await inspectDocx(bytes, name);
  const { html, images } = await docxToHtml(bytes, name);
  signal?.throwIfAborted();
  const { blocks } = await htmlToBlocks(html, { signal, resolveImage: (src) => images.get(src) });
  if (blocks.length === 0) throw new ToolError(s.empty(name));
  return { blocks, title: firstHeading(blocks) ?? baseName(name) };
}

export function setupFor(options: Options, title?: string): PageSetup {
  const footer =
    options.pageNumbers === 'number'
      ? s.pageNumberOnly
      : options.pageNumbers === 'number-of-total'
        ? s.pageNumberTemplate
        : undefined;
  return pageSetup({
    paper: options.paper,
    orientation: options.orientation,
    marginMm: options.margin,
    fontSize: options.fontSize,
    lineHeight: options.lineHeight,
    ...(footer ? { footer } : {}),
    ...(title ? { title } : {}),
  });
}

export function pdfName(name: string): string {
  return `${baseName(name)}.pdf`;
}
